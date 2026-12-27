from fastapi import APIRouter, Body, Depends, Request, Response

from src.api.deps import body_schema, read_id, require_user
from src.db.models import Service
from src.errors import ValidationFailed

PREFIX = "/api/v1/services"
NOT_FOUND = "Serviço não encontrado"
router = APIRouter(prefix=PREFIX, tags=["services"], dependencies=[Depends(require_user)])

FIELDS = {
    "name": {"type": "string", "maxLength": 100},
    "description": {"type": "string", "nullable": True, "maxLength": 500},
    "duration_minutes": {"type": "integer", "minimum": 1, "maximum": 1440},
    "price_cents": {"type": "integer", "nullable": True, "minimum": 0, "description": "Em centavos: 3500 = R$ 35,00"},
    "active": {"type": "boolean", "default": True},
}
CREATE = Body(
    ...,
    json_schema_extra=body_schema(["name", "duration_minutes"], FIELDS),
    openapi_examples={"barba": {"summary": "Novo serviço", "value": {
        "name": "Barba", "description": "Toalha quente, navalha e hidratação", "duration_minutes": 30, "price_cents": 3500,
    }}},
)
UPDATE = Body(
    ...,
    json_schema_extra=body_schema([], FIELDS),
    openapi_examples={
        "preco": {"summary": "Mudar o preço", "value": {"price_cents": 4000}},
        "reativar": {"summary": "Reativar", "value": {"active": True}},
    },
)


def _view(service: Service) -> dict:
    return {
        "id": str(service.id),
        "name": service.name,
        "description": service.description,
        "duration_minutes": service.duration_minutes,
        "price_cents": service.price_cents,
        "active": service.active,
        "created_at": service.created_at.isoformat(),
        "updated_at": service.updated_at.isoformat(),
    }


@router.get("", summary="Listar serviços")
async def list_services(request: Request, active: str | None = None):
    if active not in (None, "true", "false"):
        raise ValidationFailed.field("active", "Use true ou false", "invalid_value")
    rows = await request.app.state.catalog.list_services(None if active is None else active == "true")
    return {"data": [_view(row) for row in rows], "meta": {"total": len(rows)}}


@router.post("", status_code=201, summary="Cadastrar serviço")
async def create_service(request: Request, response: Response, body: dict = CREATE):
    service = await request.app.state.catalog.create_service(body)
    response.headers["Location"] = f"{PREFIX}/{service.id}"
    return {"data": _view(service)}


@router.get("/{service_id}", summary="Ver serviço")
async def get_service(request: Request, service_id: str):
    return {"data": _view(await request.app.state.catalog.get_service(read_id(service_id, NOT_FOUND)))}


@router.patch("/{service_id}", summary="Alterar só os campos enviados")
async def update_service(request: Request, service_id: str, body: dict = UPDATE):
    return {"data": _view(await request.app.state.catalog.update_service(read_id(service_id, NOT_FOUND), body))}


@router.delete("/{service_id}", status_code=204, summary="Desativar serviço (mantém os agendamentos)")
async def deactivate_service(request: Request, service_id: str):
    await request.app.state.catalog.deactivate_service(read_id(service_id, NOT_FOUND))
