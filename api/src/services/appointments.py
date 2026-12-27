"""Agenda no painel: a API confere e grava; o worker leva ao Google e avisa o cliente."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from src.db.dao import AppointmentDAO, AppointmentNoticeDAO, ContactDAO, HolidayDAO, ServiceDAO
from src.db.models import Appointment, AppointmentNotice, Contact, Message, Service, User
from src.db.session import SessionFactory
from src.errors import Conflict, NotFound, Unavailable, ValidationFailed
from src.services.holidays import affects
from src.services.reader import Reader
from src.services.scheduling import AgendaUnavailable, SchedulingError, SchedulingService

MAX_DAYS = 62


@dataclass(frozen=True)
class Notice:
    row: AppointmentNotice
    message: Message | None
    created_by: str | None

    @property
    def status(self) -> str:
        """Situação para o painel: a mensagem gravada ainda pode estar saindo ou ter sido recusada."""
        if self.row.status != "sent" or self.message is None:
            return self.row.status
        return {"sent": "sent", "failed": "failed"}.get(self.message.status, "pending")


@dataclass(frozen=True)
class Booking:
    appointment: Appointment
    contact: Contact
    service: Service
    notices: Sequence[Notice] = ()


def parse_period(first: date, last: date) -> None:
    if last < first:
        raise ValidationFailed.field("to", "Deve ser igual ou depois de from", "invalid_value")
    if (last - first).days >= MAX_DAYS:
        raise ValidationFailed.field("to", f"O período pode ter até {MAX_DAYS} dias", "out_of_range")


class AppointmentService:
    def __init__(self, sessions: SessionFactory, scheduling: SchedulingService | None, timezone: ZoneInfo):
        """scheduling=None: sem Google configurado, dá para consultar, mas não para marcar."""
        self._sessions, self._scheduling, self._timezone = sessions, scheduling, timezone

    def _agenda(self) -> SchedulingService:
        if self._scheduling is None:
            raise Unavailable("O Google Calendar não está configurado")
        return self._scheduling

    @staticmethod
    async def _call(action):
        try:
            return await action
        except AgendaUnavailable as error:
            raise Unavailable(str(error)) from error
        except SchedulingError as error:
            raise Conflict(str(error)) from error

    async def _bookings(self, session, rows) -> list[Booking]:
        notices: dict[UUID, list[Notice]] = {}
        for row, message, name in await AppointmentNoticeDAO(session).of([a.id for a, _, _ in rows]):
            notices.setdefault(row.appointment_id, []).append(Notice(row, message, name))
        return [Booking(a, contact, service, notices.get(a.id, [])) for a, contact, service in rows]

    async def list_period(self, first: date, last: date) -> list[Booking]:
        parse_period(first, last)
        start = datetime.combine(first, time.min, self._timezone)
        end = datetime.combine(last + timedelta(days=1), time.min, self._timezone)
        async with self._sessions() as session:
            return await self._bookings(session, await AppointmentDAO(session).detailed(start, end))

    async def on_holiday(self, holiday_id: UUID, now: datetime) -> list[Booking]:
        async with self._sessions() as session:
            holiday = await HolidayDAO(session).get(holiday_id)
            if holiday is None:
                raise NotFound("Feriado não encontrado")
            rows = await AppointmentDAO(session).detailed(now, now + timedelta(days=3650))
            hit = [row for row in rows if affects(holiday, row[0].starts_at, row[0].ends_at, self._timezone)]
            return await self._bookings(session, hit)

    async def get(self, appointment_id: UUID) -> Booking:
        async with self._sessions() as session:
            rows = await AppointmentDAO(session).detailed(appointment_id=appointment_id)
            if not rows:
                raise NotFound("Agendamento não encontrado")
            return (await self._bookings(session, rows))[0]

    async def availability(self, day: date, service_id: UUID | None, appointment_id: UUID | None) -> list[datetime]:
        """appointment_id: ao remarcar, vale a duração dele, e o horário atual não conta como ocupado."""
        agenda, ignore = self._agenda(), None
        if appointment_id:
            ignore = (await self.get(appointment_id)).appointment
            length = ignore.ends_at - ignore.starts_at
        else:
            length = timedelta(minutes=(await self._active_service(service_id)).duration_minutes)
        try:
            return await agenda.slots(day, length, ignore)
        except AgendaUnavailable as error:
            raise Unavailable(str(error)) from error
        except SchedulingError:  # feriado ou data passada: não há horário livre
            return []

    async def _active_service(self, service_id: UUID) -> Service:
        async with self._sessions() as session:
            service = await ServiceDAO(session).get(service_id)
        if service is None or not service.active:
            raise ValidationFailed.field("service_id", "Escolha um serviço ativo", "invalid_value")
        return service

    async def create(self, data: dict, user: User) -> Booking:
        reader = Reader(data, ("contact_id", "service_id", "starts_at", "attendee_name"))
        contact_id, service_id = reader.uuid("contact_id"), reader.uuid("service_id")
        start = reader.instant("starts_at", self._timezone)
        attendee = reader.text("attendee_name", 100, required=False)
        reader.finish()
        agenda, service = self._agenda(), await self._active_service(service_id)
        async with self._sessions() as session:
            if await ContactDAO(session).get(contact_id) is None:
                raise ValidationFailed.field("contact_id", "Cliente não encontrado", "invalid_value")
        appointment_id = await self._call(
            agenda.save_new(contact_id, service, start, attendee, AppointmentNotice(created_by=user.id))
        )
        await agenda.enqueue(appointment_id)
        return await self.get(appointment_id)

    async def reschedule(self, appointment_id: UUID, data: dict, user: User) -> Booking:
        reader = Reader(data, ("starts_at", "reason"))
        start, reason = reader.instant("starts_at", self._timezone), reader.text("reason", 200)
        reader.finish()
        agenda = self._agenda()
        current = (await self.get(appointment_id)).appointment
        if current.starts_at == start:
            raise Conflict("Escolha um horário diferente do atual")
        await self._call(
            agenda.save_move(current.contact_id, appointment_id, start, AppointmentNotice(reason=reason, created_by=user.id))
        )
        await agenda.enqueue(appointment_id)
        return await self.get(appointment_id)
