"""Senhas, tokens JWT e sessões de login."""

import asyncio
from collections import deque
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from src.config import Settings
from src.db.dao import AuthSessionDAO, UserDAO
from src.db.models import AuthSession, User
from src.db.session import SessionFactory
from src.errors import TooManyRequests, Unauthorized
from src.logs import get_logger, mask_email
from src.services.reader import Reader

log = get_logger("auth")
ALGORITHM = "HS256"
REUSE_GRACE = timedelta(seconds=10)  # duas abas renovando ao mesmo tempo
MAX_FAILURES = 5
FAILURE_WINDOW = timedelta(minutes=15)
NOT_LOGGED = "Faça login para continuar"


@dataclass(frozen=True)
class Tokens:
    access: str
    refresh: str | None = None  # None: o cookie atual continua valendo


class Passwords:
    """Argon2id em thread; o semáforo limita a memória usada por logins simultâneos."""

    def __init__(self):
        self._hasher = PasswordHasher()
        self._slots = asyncio.Semaphore(4)
        self._decoy: str | None = None

    async def hash(self, password: str) -> str:
        async with self._slots:
            return await asyncio.to_thread(self._hasher.hash, password)

    async def matches(self, password_hash: str | None, password: str) -> bool:
        """Sem usuário, confere um hash falso: o tempo não revela se o email existe."""
        if self._decoy is None:
            self._decoy = await self.hash(str(uuid4()))
        async with self._slots:
            return await asyncio.to_thread(self._verify, password_hash or self._decoy, password) and password_hash is not None

    def _verify(self, password_hash: str, password: str) -> bool:
        try:
            return self._hasher.verify(password_hash, password)
        except (VerificationError, InvalidHashError):
            return False


class LoginLimiter:
    """Tentativas por email e IP, em memória."""

    def __init__(self, max_keys: int = 10_000):
        self._attempts: dict[tuple[str, str], deque[datetime]] = {}
        self._max_keys = max_keys

    def register(self, key: tuple[str, str], now: datetime) -> None:
        """Conta antes de conferir a senha, para tentativas simultâneas não passarem do limite."""
        attempts = self._attempts.setdefault(key, deque())
        while attempts and now - attempts[0] >= FAILURE_WINDOW:
            attempts.popleft()
        if len(attempts) >= MAX_FAILURES:
            wait = int((attempts[0] + FAILURE_WINDOW - now).total_seconds()) + 1
            raise TooManyRequests("Muitas tentativas de login. Tente mais tarde", wait)
        attempts.append(now)
        while len(self._attempts) > self._max_keys:
            self._attempts.pop(next(iter(self._attempts)))

    def clear(self, key: tuple[str, str]) -> None:
        self._attempts.pop(key, None)


class AuthService:
    def __init__(self, sessions: SessionFactory, settings: Settings, passwords: Passwords, clock=None):
        self._sessions, self._secret, self._passwords = sessions, settings.jwt_secret, passwords
        self._access_ttl = timedelta(minutes=settings.access_token_minutes)
        self._refresh_ttl = timedelta(days=settings.refresh_token_days)
        self._limiter = LoginLimiter()
        self._now = clock or (lambda: datetime.now(UTC))

    async def login(self, data: dict, ip: str) -> tuple[User, Tokens]:
        reader = Reader(data, ("email", "password"))
        email, password = reader.email("email"), reader.password("password", minimum=1)
        reader.finish()
        key = (email, ip)
        try:
            self._limiter.register(key, self._now())
        except TooManyRequests:
            log.warning("login bloqueado por excesso de tentativas", email=mask_email(email))
            raise
        async with self._sessions() as session:
            user = await UserDAO(session).find_by_email(email)
        checked_hash = user.password_hash if user else None
        valid = await self._passwords.matches(checked_hash, password)
        if valid:
            async with self._sessions.begin() as session:
                # A senha pode ter mudado, ou o usuário ter sido desativado, durante a conferência
                user = await UserDAO(session).get_for_share(user.id)
                valid = user is not None and user.active and user.password_hash == checked_hash
                if valid:
                    now = self._now()
                    record = AuthSession(
                        id=uuid4(), user_id=user.id, refresh_jti=uuid4(), expires_at=now + self._refresh_ttl
                    )
                    session.add(record)
                    await AuthSessionDAO(session).delete_expired(user.id, now)
        if not valid:
            log.warning("login recusado", email=mask_email(email))
            raise Unauthorized("Email ou senha inválidos")
        self._limiter.clear(key)
        log.info("login", user_id=str(user.id))
        return user, Tokens(self._access(record, now), self._refresh(record, now))

    async def authenticate(self, token: str | None) -> User:
        claims = self._decode(token, "access")
        async with self._sessions() as session:
            found = await AuthSessionDAO(session).with_user(claims["sid"])
        if found is None or not self._usable(*found, claims):
            raise Unauthorized(NOT_LOGGED)
        return found[1]

    async def refresh(self, token: str | None) -> Tokens:
        claims = self._decode(token, "refresh")
        reused = False
        async with self._sessions.begin() as session:
            found = await AuthSessionDAO(session).with_user(claims["sid"], for_update=True)
            if found is None or not self._usable(*found, claims):
                raise Unauthorized(NOT_LOGGED)
            record, now = found[0], self._now()
            if claims["jti"] == record.refresh_jti:
                record.previous_jti, record.refresh_jti, record.rotated_at = record.refresh_jti, uuid4(), now
                record.expires_at = now + self._refresh_ttl
                tokens = Tokens(self._access(record, now), self._refresh(record, now))
            elif claims["jti"] == record.previous_jti and now - record.rotated_at <= REUSE_GRACE:
                tokens = Tokens(self._access(record, now))
            else:
                record.revoked_at, reused = now, True
        # Fora da transação: o encerramento precisa ficar gravado mesmo devolvendo erro
        if reused:
            log.warning("refresh_token reutilizado; sessão encerrada", user_id=str(claims["sub"]))
            raise Unauthorized(NOT_LOGGED)
        return tokens

    async def logout(self, refresh_token: str | None, access_token: str | None) -> None:
        """Aceita tokens vencidos: quem sai não precisa renovar antes."""
        for token, kind in ((refresh_token, "refresh"), (access_token, "access")):
            try:
                claims = self._decode(token, kind, check_expiration=False)
            except Unauthorized:
                continue
            async with self._sessions.begin() as session:
                await AuthSessionDAO(session).revoke(claims["sid"], self._now())

    def _usable(self, record: AuthSession, user: User, claims: dict) -> bool:
        return (
            record.revoked_at is None and record.expires_at > self._now() and user.active and user.id == claims["sub"]
        )

    def _access(self, record: AuthSession, now: datetime) -> str:
        return self._encode(record, "access", uuid4(), now, now + self._access_ttl)

    def _refresh(self, record: AuthSession, now: datetime) -> str:
        return self._encode(record, "refresh", record.refresh_jti, now, record.expires_at)

    def _encode(self, record: AuthSession, kind: str, jti: UUID, now: datetime, expires: datetime) -> str:
        claims = {
            "sub": str(record.user_id), "sid": str(record.id), "jti": str(jti), "typ": kind, "iat": now, "exp": expires,
        }
        return jwt.encode(claims, self._secret, algorithm=ALGORITHM)

    def _decode(self, token: str | None, kind: str, check_expiration: bool = True) -> dict:
        try:
            claims = jwt.decode(
                token or "", self._secret, algorithms=[ALGORITHM],
                options={"require": ["sub", "sid", "jti", "typ", "exp"], "verify_exp": check_expiration},
            )
            if claims["typ"] != kind:
                raise ValueError
            return claims | {name: UUID(claims[name]) for name in ("sub", "sid", "jti")}
        except (jwt.PyJWTError, ValueError, TypeError, AttributeError):
            raise Unauthorized(NOT_LOGGED) from None
