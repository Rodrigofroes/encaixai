"""Serviços, horários de atendimento e feriados: validação própria e regras de cadastro."""

from collections.abc import Sequence
from datetime import UTC, date, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy.exc import IntegrityError

from src.db.dao import AppointmentDAO, BusinessHoursDAO, HolidayDAO, ServiceDAO
from src.db.models import Appointment, BusinessHours, Holiday, Service
from src.db.session import SessionFactory
from src.errors import Conflict, NotFound
from src.services.holidays import affects
from src.services.reader import Reader


def parse_service(data: dict, partial: bool = False) -> dict:
    """partial: só os campos enviados são lidos e devolvidos."""
    reader = Reader(data, ("name", "description", "duration_minutes", "price_cents", "active"))
    values = {
        "name": reader.text("name", 100, required=not partial or reader.has("name")),
        "description": reader.text("description", 500, required=False),
        "duration_minutes": reader.integer("duration_minutes", 1, 1440, required=not partial or reader.has("duration_minutes")),
        "price_cents": reader.integer("price_cents", 0, 100_000_000, required=False),
        "active": reader.boolean("active", True),
    }
    if partial and not data:
        reader.fail("body", "Envie ao menos um campo", "required")
    reader.finish()
    return {k: v for k, v in values.items() if reader.has(k)} if partial else values


def parse_intervals(data: dict) -> list[tuple[time, time]]:
    """Faixas de um dia, em ordem. Lista vazia = fechado."""
    reader = Reader(data, ("intervals",))
    items = data.get("intervals")
    if not isinstance(items, list) or len(items) > 10:
        reader.fail("intervals", "Deve ser uma lista de até 10 faixas")
        items = []
    result = []
    for index, item in enumerate(items):
        prefix = f"intervals[{index}]"
        if not isinstance(item, dict):
            reader.fail(prefix, "Deve ter opens_at e closes_at")
            continue
        inner = Reader(item, ("opens_at", "closes_at"), prefix + ".")
        opens, closes = inner.clock("opens_at"), inner.clock("closes_at")
        if opens and closes and closes <= opens:
            inner.fail("closes_at", "Deve ser depois de opens_at")
        reader.errors += inner.errors
        if not inner.errors:
            result.append((opens, closes))
    result.sort()
    if any(later[0] < earlier[1] for earlier, later in zip(result, result[1:])):
        reader.fail("intervals", "As faixas não podem se sobrepor", "overlap")
    reader.finish()
    return result


def parse_holiday(data: dict, today: date) -> dict:
    reader = Reader(data, ("date", "name", "repeats_yearly", "closed_from", "closed_until"))
    values = {
        "date": reader.day("date"),
        "name": reader.text("name", 100),
        "repeats_yearly": reader.boolean("repeats_yearly", False),
        "closed_from": reader.clock("closed_from", required=False),
        "closed_until": reader.clock("closed_until", required=False),
    }
    if values["date"] and values["date"] < today and not values["repeats_yearly"]:
        reader.fail("date", "Essa data já passou; use repeats_yearly para repetir todo ano")
    if values["closed_until"] is not None and values["closed_until"] <= (values["closed_from"] or time.min):
        reader.fail("closed_until", "Deve ser depois de closed_from")
    reader.finish()
    return values


class CatalogService:
    def __init__(self, sessions: SessionFactory, timezone: ZoneInfo, clock=None):
        self._sessions, self._timezone = sessions, timezone
        self._now = clock or (lambda: datetime.now(UTC))

    async def list_services(self, active: bool | None) -> list[Service]:
        async with self._sessions() as session:
            return list(await ServiceDAO(session).list_all(active))

    async def get_service(self, service_id: UUID) -> Service:
        async with self._sessions() as session:
            return self._found(await ServiceDAO(session).get(service_id))

    @staticmethod
    def _found(service: Service | None) -> Service:
        if service is None:
            raise NotFound("Serviço não encontrado")
        return service

    async def create_service(self, data: dict) -> Service:
        service = Service(**parse_service(data))
        return await self._save_service(lambda session: self._add(session, service))

    @staticmethod
    async def _add(session, service: Service) -> Service:
        session.add(service)
        return service

    async def update_service(self, service_id: UUID, data: dict) -> Service:
        values = parse_service(data, partial=True)

        async def change(session) -> Service:
            service = self._found(await ServiceDAO(session).get(service_id, for_update=True))
            for key, value in values.items():
                setattr(service, key, value)
            return service

        return await self._save_service(change)

    async def _save_service(self, change) -> Service:
        try:
            async with self._sessions.begin() as session:
                service = await change(session)
                await session.flush()
                await session.refresh(service)
                return service
        except IntegrityError:
            raise Conflict("Já existe um serviço com esse nome, ativo ou desativado") from None

    async def deactivate_service(self, service_id: UUID) -> None:
        """Não apaga: os agendamentos apontam para o serviço."""
        await self.update_service(service_id, {"active": False})

    async def business_hours(self) -> list[BusinessHours]:
        async with self._sessions() as session:
            return list(await BusinessHoursDAO(session).list_all())

    async def replace_day(self, weekday: int, data: dict) -> list[BusinessHours]:
        rows = [BusinessHours(weekday=weekday, opens_at=a, closes_at=b) for a, b in parse_intervals(data)]
        async with self._sessions.begin() as session:
            await BusinessHoursDAO(session).replace_day(weekday, rows)
        return rows

    async def _scheduled(self, session) -> Sequence[Appointment]:
        now = self._now()
        return await AppointmentDAO(session).scheduled_between(now, now + timedelta(days=3650))

    def _affected(self, holiday: Holiday, scheduled: Sequence[Appointment]) -> int:
        return sum(affects(holiday, a.starts_at, a.ends_at, self._timezone) for a in scheduled)

    async def list_holidays(self) -> list[tuple[Holiday, int]]:
        """Com a quantidade de agendamentos futuros em cada um."""
        async with self._sessions() as session:
            holidays, scheduled = await HolidayDAO(session).list_all(), await self._scheduled(session)
        return [(holiday, self._affected(holiday, scheduled)) for holiday in holidays]

    async def create_holiday(self, data: dict) -> tuple[Holiday, int]:
        """Devolve também quantos agendamentos já marcados caem no período; nenhum é cancelado."""
        now = self._now()
        holiday = Holiday(**parse_holiday(data, now.astimezone(self._timezone).date()))
        try:
            async with self._sessions.begin() as session:
                session.add(holiday)
                await session.flush()
                await session.refresh(holiday)
                scheduled = await self._scheduled(session)
        except IntegrityError:
            raise Conflict("Já existe um feriado nessa data") from None
        return holiday, self._affected(holiday, scheduled)

    async def delete_holiday(self, holiday_id: UUID) -> None:
        async with self._sessions.begin() as session:
            holiday = await HolidayDAO(session).get(holiday_id)
            if holiday is None:
                raise NotFound("Feriado não encontrado")
            await session.delete(holiday)
