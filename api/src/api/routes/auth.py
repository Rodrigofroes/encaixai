from fastapi import APIRouter, Body, Depends, Request, Response, Security

from src.api.deps import REFRESH_COOKIE, TOKEN_COOKIE, body_schema, refresh_cookie, require_user
from src.db.models import User
from src.services.auth import Tokens

PREFIX = "/api/v1/auth"
router = APIRouter(prefix=PREFIX, tags=["auth"])
PATHS = {TOKEN_COOKIE: "/api/v1", REFRESH_COOKIE: PREFIX}  # o refresh_token só circula nas rotas de auth

LOGIN = Body(
    ...,
    json_schema_extra=body_schema(["email", "password"], {
        "email": {"type": "string", "format": "email"}, "password": {"type": "string", "format": "password"},
    }),
    openapi_examples={"login": {"summary": "Login", "value": {"email": "admin@empresa.com", "password": "sua-senha"}}},
)


def _view(user: User) -> dict:
    return {"id": str(user.id), "name": user.name, "email": user.email, "role": user.role}


def _flags(request: Request, name: str) -> dict:
    secure = request.app.state.settings.cookie_secure
    return {"key": name, "path": PATHS[name], "httponly": True, "secure": secure, "samesite": "strict"}


def _set_cookies(request: Request, response: Response, tokens: Tokens) -> None:
    settings = request.app.state.settings
    response.set_cookie(value=tokens.access, max_age=settings.access_token_minutes * 60, **_flags(request, TOKEN_COOKIE))
    if tokens.refresh:
        response.set_cookie(
            value=tokens.refresh, max_age=settings.refresh_token_days * 86400, **_flags(request, REFRESH_COOKIE)
        )


@router.post("/login", summary="Entrar (os tokens vão em cookies HttpOnly)")
async def login(request: Request, response: Response, body: dict = LOGIN):
    ip = request.client.host if request.client else ""
    user, tokens = await request.app.state.auth.login(body, ip)
    _set_cookies(request, response, tokens)
    return {"data": _view(user)}


@router.post("/refresh", status_code=204, summary="Renovar os cookies")
async def refresh(request: Request, response: Response, token: str | None = Security(refresh_cookie)):
    _set_cookies(request, response, await request.app.state.auth.refresh(token))


@router.post("/logout", status_code=204, summary="Sair e encerrar a sessão")
async def logout(request: Request, response: Response):
    await request.app.state.auth.logout(request.cookies.get(REFRESH_COOKIE), request.cookies.get(TOKEN_COOKIE))
    for name in PATHS:
        response.delete_cookie(**_flags(request, name))


@router.get("/me", summary="Usuário logado")
async def me(user: User = Depends(require_user)):
    return {"data": _view(user)}
