"""Usuários da API: validação própria e regras de cadastro."""

from collections.abc import Sequence
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy.exc import IntegrityError

from src.db.dao import AuthSessionDAO, UserDAO
from src.db.models import User
from src.db.session import SessionFactory
from src.errors import Conflict, NotFound
from src.services.auth import Passwords
from src.services.reader import Reader

ROLES = ("admin", "user")


def parse_user(data: dict, partial: bool = False) -> dict:
    """partial: só os campos enviados são lidos e devolvidos."""
    reader = Reader(data, ("name", "email", "password", "role", "active"))
    needed = lambda field: not partial or reader.has(field)  # noqa: E731
    values = {
        "name": reader.text("name", 100, required=needed("name")),
        "email": reader.email("email", required=needed("email")),
        "password": reader.password("password", required=needed("password")),
        "role": reader.choice("role", ROLES, "user"),
        "active": reader.boolean("active", True),
    }
    if partial and not data:
        reader.fail("body", "Envie ao menos um campo", "required")
    reader.finish()
    return {k: v for k, v in values.items() if reader.has(k)} if partial else values


class UserService:
    def __init__(self, sessions: SessionFactory, passwords: Passwords):
        self._sessions, self._passwords = sessions, passwords

    async def list_all(self) -> Sequence[User]:
        async with self._sessions() as session:
            return await UserDAO(session).list_all()

    async def get(self, user_id: UUID) -> User:
        async with self._sessions() as session:
            return self._found(await UserDAO(session).get(user_id))

    @staticmethod
    def _found(user: User | None) -> User:
        if user is None:
            raise NotFound("Usuário não encontrado")
        return user

    async def _with_hash(self, values: dict) -> dict:
        if "password" in values:
            values["password_hash"] = await self._passwords.hash(values.pop("password"))
        return values

    async def create(self, data: dict) -> User:
        user = User(**await self._with_hash(parse_user(data)))
        try:
            async with self._sessions.begin() as session:
                session.add(user)
                await session.flush()
                await session.refresh(user)
        except IntegrityError:
            raise Conflict("Já existe um usuário com esse email") from None
        return user

    async def update(self, user_id: UUID, data: dict) -> User:
        return await self._change(user_id, await self._with_hash(parse_user(data, partial=True)))

    async def deactivate(self, user_id: UUID) -> None:
        await self._change(user_id, {"active": False})

    async def _change(self, user_id: UUID, values: dict) -> User:
        try:
            async with self._sessions.begin() as session:
                dao = UserDAO(session)
                loses_admin = values.get("role") == "user" or values.get("active") is False
                # Trava todos os admins: dois pedidos simultâneos não podem remover os dois últimos
                admins = await dao.lock_active_admins() if loses_admin else []
                user = self._found(await dao.get_for_update(user_id))
                if loses_admin and [admin.id for admin in admins] == [user.id]:
                    raise Conflict("Este é o último administrador ativo")
                for key, value in values.items():
                    setattr(user, key, value)
                if "password_hash" in values or values.get("active") is False:
                    await AuthSessionDAO(session).revoke_user(user.id, datetime.now(UTC))
                await session.flush()
                await session.refresh(user)
                return user
        except IntegrityError:
            raise Conflict("Já existe um usuário com esse email") from None

    async def save_admin(self, name: str, email: str, password: str) -> bool:
        """Usado só pelo terminal. Devolve True se criou, False se já existia e foi redefinido."""
        values = parse_user({"name": name, "email": email, "password": password, "role": "admin"})
        async with self._sessions() as session:
            existing = await UserDAO(session).find_by_email(values["email"])
        if existing is None:
            await self.create({"name": name, "email": email, "password": password, "role": "admin"})
            return True
        await self._change(existing.id, await self._with_hash({"password": password, "role": "admin", "active": True}))
        return False
