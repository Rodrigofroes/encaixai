from fastapi import APIRouter, Body, Depends, Request, Response

from src.api.deps import body_schema, read_id, require_admin
from src.db.models import User
from src.services.users import ROLES

PREFIX = "/api/v1/users"
NOT_FOUND = "Usuário não encontrado"
router = APIRouter(prefix=PREFIX, tags=["users"], dependencies=[Depends(require_admin)])

FIELDS = {
    "name": {"type": "string", "maxLength": 100},
    "email": {"type": "string", "format": "email", "maxLength": 254},
    "password": {"type": "string", "format": "password", "minLength": 6, "maxLength": 128},
    "role": {"type": "string", "enum": list(ROLES), "default": "user"},
    "active": {"type": "boolean", "default": True},
}
CREATE = Body(
    ...,
    json_schema_extra=body_schema(["name", "email", "password"], FIELDS),
    openapi_examples={"usuario": {"summary": "Usuário comum", "value": {
        "name": "Ana", "email": "ana@empresa.com", "password": "troque-esta-senha", "role": "user",
    }}},
)
UPDATE = Body(
    ...,
    json_schema_extra=body_schema([], FIELDS),
    openapi_examples={
        "senha": {"summary": "Trocar a senha (encerra as sessões)", "value": {"password": "nova-senha-longa"}},
        "perfil": {"summary": "Tornar admin", "value": {"role": "admin"}},
        "reativar": {"summary": "Reativar", "value": {"active": True}},
    },
)


def _view(user: User) -> dict:
    return {
        "id": str(user.id),
        "name": user.name,
        "email": user.email,
        "role": user.role,
        "active": user.active,
        "created_at": user.created_at.isoformat(),
        "updated_at": user.updated_at.isoformat(),
    }


@router.get("", summary="Listar usuários")
async def list_users(request: Request):
    rows = await request.app.state.users.list_all()
    return {"data": [_view(row) for row in rows], "meta": {"total": len(rows)}}


@router.post("", status_code=201, summary="Cadastrar usuário")
async def create_user(request: Request, response: Response, body: dict = CREATE):
    user = await request.app.state.users.create(body)
    response.headers["Location"] = f"{PREFIX}/{user.id}"
    return {"data": _view(user)}


@router.get("/{user_id}", summary="Ver usuário")
async def get_user(request: Request, user_id: str):
    return {"data": _view(await request.app.state.users.get(read_id(user_id, NOT_FOUND)))}


@router.patch("/{user_id}", summary="Alterar só os campos enviados")
async def update_user(request: Request, user_id: str, body: dict = UPDATE):
    return {"data": _view(await request.app.state.users.update(read_id(user_id, NOT_FOUND), body))}


@router.delete("/{user_id}", status_code=204, summary="Desativar usuário e encerrar as sessões")
async def deactivate_user(request: Request, user_id: str):
    await request.app.state.users.deactivate(read_id(user_id, NOT_FOUND))
