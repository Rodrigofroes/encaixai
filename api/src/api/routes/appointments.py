from datetime import date

from fastapi import APIRouter, Body, Depends, Request

from src.api.deps import body_schema, read_day, read_id, require_user
from src.db.models import User
from src.errors import ValidationFailed
from src.services.appointments import Booking, Notice

NOT_FOUND = "Agendamento não encontrado"
router = APIRouter(prefix="/api/v1", tags=["appointments"], dependencies=[Depends(require_user)])
STARTS_AT = {"type": "string", "format": "date-time", "description": "Sem fuso, vale o da empresa"}
CREATE = Body(
    ...,
    json_schema_extra=body_schema(["contact_id", "service_id", "starts_at"], {
        "contact_id": {"type": "string", "format": "uuid"},
        "service_id": {"type": "string", "format": "uuid"},
        "starts_at": STARTS_AT,
        "attendee_name": {"type": "string", "nullable": True, "maxLength": 100, "description": "Quem será atendido, se não for o cliente"},
    }),
)
RESCHEDULE = Body(
    ...,
    json_schema_extra=body_schema(["starts_at", "reason"], {
        "starts_at": STARTS_AT,
        "reason": {"type": "string", "maxLength": 200, "description": "Vai na mensagem ao cliente"},
    }),
    openapi_examples={"feriado": {"summary": "Mudar por causa de um feriado", "value": {
        "starts_at": "2027-01-02T10:00:00-03:00", "reason": "Não abriremos no Ano-Novo",
    }}},
)


def _notice(notice: Notice) -> dict:
    row = notice.row
    return {
        "kind": row.kind, "status": notice.status, "reason": row.reason, "created_by": notice.created_by,
        "previous_starts_at": row.previous_starts_at.isoformat() if row.previous_starts_at else None,
        "starts_at": row.starts_at.isoformat(), "created_at": row.created_at.isoformat(),
    }


def booking_view(item: Booking) -> dict:
    a = item.appointment
    return {
        "id": str(a.id), "status": a.status, "sync_status": a.sync_status,
        "starts_at": a.starts_at.isoformat(), "ends_at": a.ends_at.isoformat(), "attendee_name": a.attendee_name,
        "contact": {"id": str(item.contact.id), "name": item.contact.name, "phone": item.contact.phone},
        "service": {"id": str(item.service.id), "name": item.service.name},
        "notice": _notice(item.notices[-1]) if item.notices else None,
    }


def _detail(item: Booking) -> dict:
    return booking_view(item) | {
        "created_at": item.appointment.created_at.isoformat(), "history": [_notice(n) for n in reversed(item.notices)],
    }


@router.get("/appointments", summary="Agenda de um período, sem os cancelados")
async def list_appointments(request: Request, date_from: date = Depends(read_day("from")), date_to: date = Depends(read_day("to"))):
    rows = await request.app.state.appointments.list_period(date_from, date_to)
    return {"data": [booking_view(row) for row in rows], "meta": {"total": len(rows)}}


@router.get("/appointments/{appointment_id}", summary="Detalhe, com o que a equipe mudou")
async def get_appointment(request: Request, appointment_id: str):
    return {"data": _detail(await request.app.state.appointments.get(read_id(appointment_id, NOT_FOUND)))}


@router.post("/appointments", status_code=201, summary="Marcar e avisar o cliente")
async def create_appointment(request: Request, body: dict = CREATE, user: User = Depends(require_user)):
    return {"data": _detail(await request.app.state.appointments.create(body, user))}


@router.patch("/appointments/{appointment_id}", summary="Remarcar e avisar o cliente")
async def reschedule_appointment(
    request: Request, appointment_id: str, body: dict = RESCHEDULE, user: User = Depends(require_user)
):
    item = await request.app.state.appointments.reschedule(read_id(appointment_id, NOT_FOUND), body, user)
    return {"data": _detail(item)}


@router.get("/availability", summary="Horários livres de um dia")
async def list_availability(
    request: Request, day: date = Depends(read_day("date")), service_id: str | None = None, appointment_id: str | None = None
):
    if (service_id is None) == (appointment_id is None):
        raise ValidationFailed.field("service_id", "Envie service_id ou, para remarcar, appointment_id", "required")
    slots = await request.app.state.appointments.availability(
        day, read_id(service_id, "Serviço não encontrado") if service_id is not None else None,
        read_id(appointment_id, NOT_FOUND) if appointment_id is not None else None,
    )
    return {"data": [slot.isoformat() for slot in slots], "meta": {"total": len(slots)}}
