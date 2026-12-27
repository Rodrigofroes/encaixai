from datetime import UTC, datetime, time

from fastapi import APIRouter, Body, Depends, Request

from src.api.deps import body_schema, read_id, require_user
from src.api.routes.appointments import booking_view
from src.db.models import Holiday

router = APIRouter(prefix="/api/v1/holidays", tags=["holidays"], dependencies=[Depends(require_user)])

CLOCK = {"type": "string", "nullable": True, "pattern": "^([01][0-9]|2[0-3]):[0-5][0-9]$"}
CREATE = Body(
    ...,
    json_schema_extra=body_schema(["date", "name"], {
        "date": {"type": "string", "format": "date"},
        "name": {"type": "string", "maxLength": 100},
        "repeats_yearly": {"type": "boolean", "default": False},
        "closed_from": {**CLOCK, "description": "Fecha a partir desta hora. Sem os dois horários: dia inteiro"},
        "closed_until": {**CLOCK, "description": "Fica fechado até esta hora"},
    }),
    openapi_examples={
        "dia_inteiro": {"summary": "Dia inteiro, todo ano", "value": {
            "date": "2027-12-25", "name": "Natal", "repeats_yearly": True,
        }},
        "meio_periodo": {"summary": "Fecha às 12h, todo ano", "value": {
            "date": "2027-12-24", "name": "Véspera de Natal", "repeats_yearly": True, "closed_from": "12:00",
        }},
    },
)


def _clock(value: time | None) -> str | None:
    return f"{value:%H:%M}" if value is not None else None


def _view(holiday: Holiday, affected: int) -> dict:
    return {
        "id": str(holiday.id),
        "date": holiday.date.isoformat(),
        "name": holiday.name,
        "repeats_yearly": holiday.repeats_yearly,
        "closed_from": _clock(holiday.closed_from),
        "closed_until": _clock(holiday.closed_until),
        "affected_appointments": affected,
        "created_at": holiday.created_at.isoformat(),
    }


@router.get("", summary="Listar feriados")
async def list_holidays(request: Request):
    rows = await request.app.state.catalog.list_holidays()
    return {"data": [_view(*row) for row in rows], "meta": {"total": len(rows)}}


@router.post("", status_code=201, summary="Cadastrar feriado (não cancela agendamentos já marcados)")
async def create_holiday(request: Request, body: dict = CREATE):
    holiday, affected = await request.app.state.catalog.create_holiday(body)
    return {"data": _view(holiday, affected), "meta": {"affected_appointments": affected}}


@router.get("/{holiday_id}/appointments", summary="Agendamentos futuros que caem no feriado")
async def list_holiday_appointments(request: Request, holiday_id: str):
    rows = await request.app.state.appointments.on_holiday(read_id(holiday_id, "Feriado não encontrado"), datetime.now(UTC))
    return {"data": [booking_view(row) for row in rows], "meta": {"total": len(rows)}}


@router.delete("/{holiday_id}", status_code=204, summary="Remover feriado")
async def delete_holiday(request: Request, holiday_id: str):
    await request.app.state.catalog.delete_holiday(read_id(holiday_id, "Feriado não encontrado"))
