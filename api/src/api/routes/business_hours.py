from collections.abc import Iterable

from fastapi import APIRouter, Body, Depends, Request

from src.agent.prompt import WEEKDAYS
from src.api.deps import body_schema, require_user
from src.db.models import BusinessHours
from src.errors import ValidationFailed

router = APIRouter(prefix="/api/v1/business-hours", tags=["business-hours"], dependencies=[Depends(require_user)])

CLOCK = {"type": "string", "pattern": "^([01][0-9]|2[0-3]):[0-5][0-9]$"}
DAY = Body(
    ...,
    json_schema_extra=body_schema(["intervals"], {"intervals": {"type": "array", "items": {
        "type": "object", "required": ["opens_at", "closes_at"], "properties": {"opens_at": CLOCK, "closes_at": CLOCK},
    }}}),
    openapi_examples={
        "com_almoco": {"summary": "Com pausa para almoço", "value": {"intervals": [
            {"opens_at": "09:00", "closes_at": "12:00"}, {"opens_at": "14:00", "closes_at": "18:00"},
        ]}},
        "fechado": {"summary": "Fechado", "value": {"intervals": []}},
    },
)


def _view(weekday: int, rows: Iterable[BusinessHours]) -> dict:
    intervals = [
        {"opens_at": f"{r.opens_at:%H:%M}", "closes_at": f"{r.closes_at:%H:%M}"} for r in rows if r.weekday == weekday
    ]
    return {"weekday": weekday, "name": WEEKDAYS[weekday], "intervals": intervals}


@router.get("", summary="Ver a semana (0 = domingo)")
async def get_business_hours(request: Request):
    rows = await request.app.state.catalog.business_hours()
    return {"data": [_view(weekday, rows) for weekday in range(7)]}


@router.put("/{weekday}", summary="Substituir os horários de um dia (0 = domingo)")
async def replace_day(request: Request, weekday: str, body: dict = DAY):
    if weekday not in tuple("0123456"):
        raise ValidationFailed.field("weekday", "Use de 0 (domingo) a 6 (sábado)", "out_of_range")
    return {"data": _view(int(weekday), await request.app.state.catalog.replace_day(int(weekday), body))}
