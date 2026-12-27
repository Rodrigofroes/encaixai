import re
from datetime import date
from uuid import UUID

from fastapi import Depends, Request, Security
from fastapi.security import APIKeyCookie

from src.db.models import User
from src.errors import Forbidden, NotFound, ValidationFailed

TOKEN_COOKIE, REFRESH_COOKIE = "token", "refresh_token"
_HINT = "Execute POST /api/v1/auth/login: o navegador guarda o cookie e o envia sozinho. Não preencha aqui."
# auto_error=False: quem responde o 401, no formato da API, é o AuthService
token_cookie = APIKeyCookie(name=TOKEN_COOKIE, scheme_name="token", auto_error=False, description=_HINT)
refresh_cookie = APIKeyCookie(name=REFRESH_COOKIE, scheme_name="refresh_token", auto_error=False, description=_HINT)


async def require_user(request: Request, token: str | None = Security(token_cookie)) -> User:
    return await request.app.state.auth.authenticate(token)


async def require_admin(user: User = Depends(require_user)) -> User:
    if user.role != "admin":
        raise Forbidden("Só administradores têm acesso")
    return user


async def check_origin(request: Request) -> None:
    """CSRF: o navegador envia os cookies sozinho, então outra origem não pode alterar dados."""
    origin = request.headers.get("origin")
    if request.method in ("GET", "HEAD", "OPTIONS") or origin is None:
        return
    own = f"{request.url.scheme}://{request.headers.get('host', '')}"
    if origin != own and origin not in request.app.state.settings.cors_origins:
        raise Forbidden("Origem não permitida")


def read_id(raw: str, not_found: str) -> UUID:
    try:
        return UUID(raw)
    except ValueError:
        raise NotFound(not_found) from None


def read_integer(field: str, raw: str, maximum: int) -> int:
    if not (raw.isascii() and raw.isdigit() and len(raw) <= 9 and 1 <= int(raw) <= maximum):
        raise ValidationFailed.field(field, f"Deve ser um inteiro entre 1 e {maximum}", "out_of_range")
    return int(raw)


def read_day(field: str):
    """Dependência que lê ?field=AAAA-MM-DD, obrigatório."""

    async def read(request: Request) -> date:
        raw = request.query_params.get(field, "")
        try:
            if not re.fullmatch(r"20[0-9]{2}-[0-9]{2}-[0-9]{2}", raw):
                raise ValueError
            return date.fromisoformat(raw)
        except ValueError:
            raise ValidationFailed.field(field, "Use uma data válida, AAAA-MM-DD") from None

    return read


def read_search(raw: str) -> str:
    if len(raw) > 100 or "\x00" in raw:
        raise ValidationFailed.field("q", "Deve ser um texto de até 100 caracteres", "invalid_value")
    return raw.strip()


def page_meta(total: int, page: int, per_page: int) -> dict:
    return {"total": total, "page": page, "per_page": per_page, "total_pages": -(-total // per_page)}


def body_schema(required: list[str], properties: dict) -> dict:
    """Mostra os campos no /docs. Só documentação: quem valida é src/services/."""
    return {"properties": properties, "required": required, "additionalProperties": False}
