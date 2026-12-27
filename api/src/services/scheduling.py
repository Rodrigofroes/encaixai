"""Agendamentos: o banco guarda a intenção e o Google Calendar é sincronizado a partir dele."""

from collections.abc import Iterable
from datetime import UTC, date, datetime, time, timedelta
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from sqlalchemy.exc import IntegrityError

from src.db.dao import AppointmentDAO, BusinessHoursDAO, ContactDAO, HolidayDAO, ServiceDAO
from src.db.models import Appointment, AppointmentNotice, BusinessHours, Service
from src.db.session import SessionFactory
from src.logs import get_logger
from src.messaging.rabbitmq import CALENDAR_SYNC
from src.services.holidays import closed_interval, describe, falls_on
from src.tools.calendar import CalendarError, GoogleCalendar, Interval

log = get_logger("scheduling")
SLOT_STEP = timedelta(minutes=30)


class SchedulingError(Exception):
    """Recusa de regra de negócio; a mensagem pode ser explicada ao cliente."""


class AgendaUnavailable(SchedulingError):
    """O Google não respondeu: pode dar certo daqui a pouco."""


def opening_intervals(hours: Iterable[BusinessHours], day: date, timezone: ZoneInfo) -> list[Interval]:
    weekday = (day.weekday() + 1) % 7  # no banco, 0 = domingo
    return [
        (datetime.combine(day, h.opens_at, timezone), datetime.combine(day, h.closes_at, timezone))
        for h in hours if h.weekday == weekday
    ]


def subtract(intervals: Iterable[Interval], removed: Interval) -> list[Interval]:
    start, end = removed
    result = []
    for a, b in intervals:
        if b <= start or a >= end:
            result.append((a, b))
            continue
        if a < start:
            result.append((a, start))
        if b > end:
            result.append((end, b))
    return result


def is_free(start: datetime, end: datetime, opening: list[Interval], busy: list[Interval]) -> bool:
    return any(a <= start and end <= b for a, b in opening) and not any(a < end and start < b for a, b in busy)


class SchedulingService:
    def __init__(self, sessions: SessionFactory, calendar: GoogleCalendar, rabbit, timezone: ZoneInfo, clock=None):
        self._sessions, self._calendar, self._rabbit, self._timezone = sessions, calendar, rabbit, timezone
        self._now = clock or (lambda: datetime.now(UTC))

    async def _service(self, name: str) -> Service:
        async with self._sessions() as session:
            service = await ServiceDAO(session).find_by_name(name)
            if service is None or not service.active:
                names = ", ".join(s.name for s in await ServiceDAO(session).list_active())
                raise SchedulingError(f"Serviço não encontrado. Serviços disponíveis: {names or 'nenhum'}")
            return service

    async def _day(self, day: date, ignore: Appointment | None = None) -> tuple[list[Interval], list[Interval], str]:
        """Expediente já sem os feriados, horários ocupados e a descrição dos feriados do dia."""
        start = datetime.combine(day, time.min, self._timezone)
        end = datetime.combine(day + timedelta(days=1), time.min, self._timezone)
        async with self._sessions() as session:
            opening = opening_intervals(await BusinessHoursDAO(session).list_all(), day, self._timezone)
            holidays = [h for h in await HolidayDAO(session).list_all() if falls_on(h, day)]
            own = await AppointmentDAO(session).scheduled_between(start, end)
        for holiday in holidays:
            opening = subtract(opening, closed_interval(holiday, day, self._timezone))
        if holidays and not opening:
            raise SchedulingError(f"Não há atendimento nesse dia: {'; '.join(map(describe, holidays))}")
        try:
            busy = await self._calendar.busy(start, end)
        except CalendarError as error:
            # Sem o Google não dá para saber os compromissos criados direto nele
            log.error("freebusy falhou", error=str(error))
            raise AgendaUnavailable("A agenda está indisponível no momento; tente de novo em alguns minutos") from error
        if ignore is not None:  # ao remarcar, o horário atual do próprio cliente não conta como ocupado
            busy = subtract(busy, (ignore.starts_at, ignore.ends_at))
            own = [a for a in own if a.id != ignore.id]
        return opening, busy + [(a.starts_at, a.ends_at) for a in own], "; ".join(map(describe, holidays))

    async def free_slots(self, service_name: str, day: date) -> list[datetime]:
        service = await self._service(service_name)
        return await self.slots(day, timedelta(minutes=service.duration_minutes))

    async def slots(self, day: date, length: timedelta, ignore: Appointment | None = None) -> list[datetime]:
        if day < self._now().astimezone(self._timezone).date():
            raise SchedulingError("Essa data já passou")
        opening, busy, _ = await self._day(day, ignore)
        now, slots = self._now(), []
        for opens, closes in opening:
            start = opens
            while start + length <= closes:
                if start > now and is_free(start, start + length, opening, busy):
                    slots.append(start)
                start += SLOT_STEP
        return slots

    async def _check(self, start: datetime, end: datetime, ignore: Appointment | None = None) -> None:
        if start <= self._now():
            raise SchedulingError("Esse horário já passou")
        opening, busy, holidays = await self._day(start.astimezone(self._timezone).date(), ignore)
        if not is_free(start, end, opening, busy):
            notice = f". Nesse dia: {holidays}" if holidays else ""
            raise SchedulingError(f"Horário indisponível ou fora do atendimento{notice}")

    async def create(
        self, contact_id: UUID, service_name: str, start: datetime, attendee: str | None = None
    ) -> tuple[Appointment, Service]:
        """attendee: quem será atendido, quando não é o próprio contato."""
        service = await self._service(service_name)
        async with self._sessions() as session:
            for appointment, booked in await AppointmentDAO(session).upcoming(contact_id, self._now()):
                if appointment.starts_at == start and booked.id == service.id:
                    return appointment, service  # turno repetido após falha: não duplica
        appointment_id = await self.save_new(contact_id, service, start, attendee)
        return await self._sync_now(appointment_id), service

    async def save_new(
        self, contact_id: UUID, service: Service, start: datetime, attendee: str | None = None,
        notice: AppointmentNotice | None = None,
    ) -> UUID:
        """Grava sem sincronizar. notice: marcado pela equipe; o worker avisa o cliente depois do Google."""
        end = start + timedelta(minutes=service.duration_minutes)
        await self._check(start, end)
        appointment_id = uuid4()
        appointment = Appointment(
            id=appointment_id, contact_id=contact_id, service_id=service.id,
            starts_at=start, ends_at=end, google_event_id=appointment_id.hex,
            attendee_name=" ".join((attendee or "").split())[:100] or None,
        )
        try:
            async with self._sessions.begin() as session:
                session.add(appointment)
                if notice:
                    await session.flush()
                    notice.appointment_id, notice.kind, notice.starts_at = appointment_id, "created", start
                    session.add(notice)
        except IntegrityError:
            raise SchedulingError("Esse horário acabou de ser ocupado") from None
        return appointment_id

    async def upcoming(self, contact_id: UUID) -> list[tuple[Appointment, Service]]:
        async with self._sessions() as session:
            return list(await AppointmentDAO(session).upcoming(contact_id, self._now()))

    async def _own(self, session, contact_id: UUID, appointment_id: UUID) -> Appointment:
        appointment = await AppointmentDAO(session).get_for_update(appointment_id)
        if appointment is None or appointment.contact_id != contact_id or appointment.status != "scheduled":
            raise SchedulingError("Agendamento não encontrado para este cliente")
        if appointment.starts_at <= self._now():
            raise SchedulingError("Esse agendamento já começou ou passou")
        return appointment

    async def reschedule(self, contact_id: UUID, appointment_id: UUID, start: datetime) -> tuple[Appointment, Service]:
        async with self._sessions() as session:
            current = await self._own(session, contact_id, appointment_id)
            service = await ServiceDAO(session).get(current.service_id)
        if start != current.starts_at:
            await self.save_move(contact_id, appointment_id, start)
        return await self._sync_now(appointment_id), service

    async def save_move(
        self, contact_id: UUID, appointment_id: UUID, start: datetime, notice: AppointmentNotice | None = None
    ) -> None:
        """Muda o horário sem sincronizar. notice: mudado pela equipe, como em save_new."""
        async with self._sessions() as session:
            current = await self._own(session, contact_id, appointment_id)
        end = start + (current.ends_at - current.starts_at)
        await self._check(start, end, ignore=current)
        try:
            async with self._sessions.begin() as session:
                appointment = await self._own(session, contact_id, appointment_id)
                if notice:
                    notice.appointment_id, notice.kind = appointment_id, "rescheduled"
                    notice.previous_starts_at, notice.starts_at = appointment.starts_at, start
                    session.add(notice)
                appointment.starts_at, appointment.ends_at = start, end
                self._mark_pending(appointment)
        except IntegrityError:
            raise SchedulingError("Esse horário acabou de ser ocupado") from None

    async def cancel(self, contact_id: UUID, appointment_id: UUID) -> Appointment:
        async with self._sessions.begin() as session:
            appointment = await self._own(session, contact_id, appointment_id)
            appointment.status = "cancelled"
            self._mark_pending(appointment)
        return await self._sync_now(appointment_id)

    @staticmethod
    def _mark_pending(appointment: Appointment) -> None:
        appointment.sync_status, appointment.sync_error, appointment.sync_attempts = "pending", None, 0

    async def _sync_now(self, appointment_id: UUID) -> Appointment:
        try:
            await self.sync(appointment_id)
        except CalendarError:
            await self.enqueue(appointment_id)
        async with self._sessions() as session:
            return await session.get(Appointment, appointment_id)

    async def enqueue(self, appointment_id: UUID) -> None:
        try:
            await self._rabbit.publish(CALENDAR_SYNC, {"appointment_id": str(appointment_id)})
        except Exception:
            # O worker republica pendências periodicamente
            log.error("falha ao enfileirar sincronização", appointment_id=str(appointment_id), exc_info=True)

    async def sync(self, appointment_id: UUID) -> bool:
        """Leva o Google ao estado do banco. Devolve True se havia algo a sincronizar."""
        failure = None
        async with self._sessions.begin() as session:
            # A linha fica bloqueada durante a chamada para não haver duas sincronizações simultâneas
            appointment = await AppointmentDAO(session).get_for_update(appointment_id)
            if appointment is None or appointment.sync_status == "synced":
                return False
            appointment.sync_attempts += 1
            try:
                if appointment.status == "cancelled":
                    await self._calendar.delete_event(appointment.google_event_id)
                else:
                    contact = await ContactDAO(session).get(appointment.contact_id)
                    service = await ServiceDAO(session).get(appointment.service_id)
                    note = f"\nObservação: atendimento para {appointment.attendee_name}" if appointment.attendee_name else ""
                    await self._calendar.upsert_event(
                        appointment.google_event_id, f"{service.name} - {contact.name or contact.phone}",
                        f"WhatsApp: {contact.phone}{note}", appointment.starts_at, appointment.ends_at,
                    )
                appointment.sync_status, appointment.sync_error = "synced", None
            except CalendarError as error:
                appointment.sync_status, appointment.sync_error, failure = "failed", str(error), error
        if failure is not None:
            log.error("sincronização falhou", appointment_id=str(appointment_id), error=str(failure))
            raise failure
        return True

    async def describe(self, appointment_id: UUID) -> tuple[Appointment | None, Service | None]:
        async with self._sessions() as session:
            appointment = await session.get(Appointment, appointment_id)
            return appointment, await ServiceDAO(session).get(appointment.service_id) if appointment else None
