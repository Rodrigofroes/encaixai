from datetime import datetime

from fastapi import APIRouter, Body, Depends, Request

from src.api.deps import body_schema, page_meta, read_id, read_integer, read_search, require_user
from src.services.contacts import Customer

NOT_FOUND = "Cliente não encontrado"
router = APIRouter(prefix="/api/v1/contacts", tags=["contacts"], dependencies=[Depends(require_user)])
UPDATE = Body(
    ...,
    json_schema_extra=body_schema([], {
        "name": {"type": "string", "nullable": True, "maxLength": 100, "description": "Nulo: volta a valer o nome do WhatsApp"},
        "notes": {"type": "string", "nullable": True, "maxLength": 1000, "description": "Interno: o agente não vê"},
    }),
)


def _time(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def _view(item: Customer) -> dict:
    return {
        "id": str(item.contact.id), "name": item.contact.name, "phone": item.contact.phone,
        "last_contact_at": _time(item.last_contact_at), "next_appointment_at": _time(item.next_appointment_at),
        "created_at": item.contact.created_at.isoformat(),
    }


def _detail(item: Customer) -> dict:
    return _view(item) | {
        "notes": item.contact.notes,
        "appointments": [
            {
                "id": str(a.id), "service": service.name, "status": a.status, "starts_at": a.starts_at.isoformat(),
                "ends_at": a.ends_at.isoformat(), "attendee_name": a.attendee_name,
            }
            for a, service in item.appointments
        ],
    }


@router.get("", summary="Listar clientes, do contato mais recente para o mais antigo")
async def list_contacts(request: Request, page: str = "1", per_page: str = "20", q: str = ""):
    number, size = read_integer("page", page, 1_000_000), read_integer("per_page", per_page, 100)
    rows, total = await request.app.state.contacts.list_page(number, size, read_search(q))
    return {"data": [_view(row) for row in rows], "meta": page_meta(total, number, size)}


@router.get("/{contact_id}", summary="Cliente, observações e agendamentos")
async def get_contact(request: Request, contact_id: str):
    return {"data": _detail(await request.app.state.contacts.get(read_id(contact_id, NOT_FOUND)))}


@router.patch("/{contact_id}", summary="Corrigir o nome ou as observações")
async def update_contact(request: Request, contact_id: str, body: dict = UPDATE):
    return {"data": _detail(await request.app.state.contacts.update(read_id(contact_id, NOT_FOUND), body))}
