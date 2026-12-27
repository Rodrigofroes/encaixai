from datetime import UTC, date, datetime, time, timedelta
from uuid import uuid4
from zoneinfo import ZoneInfo

import httpx
import pytest
from sqlalchemy import text

from src.agent.prompt import build_system_prompt
from src.db.dao import AppointmentDAO, ContactDAO
from src.db.models import Appointment, BusinessHours, Holiday, Service
from src.services.scheduling import SchedulingError, SchedulingService, subtract
from src.tools.calendar import CalendarError, GoogleCalendar
from tests.fakes import FakeGoogle

TZ = ZoneInfo("America/Sao_Paulo")
MONDAY = date(2030, 1, 7)
NOW = datetime(2030, 1, 6, 12, tzinfo=UTC)


def at(hour, minute=0, day=MONDAY):
    return datetime.combine(day, time(hour, minute), TZ)


@pytest.fixture
def google():
    return FakeGoogle()


@pytest.fixture
async def scheduling(sessions, google, rabbit):
    async with sessions.begin() as session:
        session.add_all([
            Service(name="Consulta", duration_minutes=60),
            BusinessHours(weekday=1, opens_at=time(9), closes_at=time(12)),
        ])
    async with httpx.AsyncClient(transport=httpx.MockTransport(google)) as http:
        yield SchedulingService(sessions, GoogleCalendar(http, google, "cal", TZ), rabbit, TZ, clock=lambda: NOW)


@pytest.fixture
async def contact(sessions):
    async with sessions.begin() as session:
        return await ContactDAO(session).upsert("5511@s.whatsapp.net", "5511", "Ana")


async def test_availability_includes_events_created_in_google(scheduling, google, contact):
    assert [f"{s:%H:%M}" for s in await scheduling.free_slots("consulta", MONDAY)] == ["09:00", "09:30", "10:00", "10:30", "11:00"]
    google.busy = [{"start": "2030-01-07T13:00:00Z", "end": "2030-01-07T13:30:00Z"}]  # 10:00-10:30 local
    assert [f"{s:%H:%M}" for s in await scheduling.free_slots("Consulta", MONDAY)] == ["09:00", "10:30", "11:00"]
    with pytest.raises(SchedulingError):
        await scheduling.create(contact.id, "Consulta", at(10))
    assert await scheduling.free_slots("Consulta", MONDAY + timedelta(days=1)) == []


async def test_create_reschedule_cancel(scheduling, google, contact):
    appointment, _ = await scheduling.create(contact.id, "Consulta", at(9))
    assert appointment.sync_status == "synced"
    assert google.events[appointment.id.hex]["start"] == {"dateTime": "2030-01-07T09:00:00-03:00", "timeZone": "America/Sao_Paulo"}
    again, _ = await scheduling.create(contact.id, "Consulta", at(9))
    assert again.id == appointment.id and len(google.events) == 1

    moved, _ = await scheduling.reschedule(contact.id, appointment.id, at(9, 30))  # sobrepõe só a si mesmo
    assert moved.sync_status == "synced"
    assert google.events[appointment.id.hex]["start"]["dateTime"] == "2030-01-07T09:30:00-03:00"

    with pytest.raises(SchedulingError):
        await scheduling.cancel(uuid4(), appointment.id)  # outro cliente não alcança
    assert (await scheduling.cancel(contact.id, appointment.id)).sync_status == "synced"
    assert google.events == {}


@pytest.mark.parametrize("start", [at(8), at(11, 30), at(9, day=MONDAY - timedelta(days=7)), at(9, day=MONDAY + timedelta(days=1))])
async def test_refuses_outside_hours_and_past(scheduling, contact, start):
    with pytest.raises(SchedulingError):
        await scheduling.create(contact.id, "Consulta", start)


async def test_google_failure_is_queued_and_recovers(scheduling, google, rabbit, contact, sessions):
    google.fail_writes = 2
    appointment, _ = await scheduling.create(contact.id, "Consulta", at(9))
    assert (appointment.sync_status, appointment.sync_attempts) == ("failed", 1)
    assert rabbit.published == [("calendar.sync", {"appointment_id": str(appointment.id)})]
    with pytest.raises(CalendarError):
        await scheduling.sync(appointment.id)
    assert await scheduling.sync(appointment.id) is True
    assert await scheduling.sync(appointment.id) is False
    assert appointment.id.hex in google.events


async def test_stale_unsynced_is_found(scheduling, google, rabbit, contact, sessions):
    google.fail_writes, rabbit.fail = 1, True
    appointment, _ = await scheduling.create(contact.id, "Consulta", at(9))
    async with sessions.begin() as session:
        assert list(await AppointmentDAO(session).stale_unsynced(timedelta(minutes=45), timedelta(days=9))) == []
        await session.execute(text("UPDATE appointments SET updated_at = now() - interval '1 hour'"))
        assert list(await AppointmentDAO(session).stale_unsynced(timedelta(minutes=45), timedelta(days=9))) == [appointment.id]


@pytest.mark.parametrize("flag", ["fail_busy", "no_access"])
async def test_never_offers_slots_without_google(scheduling, google, flag):
    setattr(google, flag, True)
    with pytest.raises(SchedulingError):
        await scheduling.free_slots("Consulta", MONDAY)


async def test_database_blocks_race(scheduling, google, contact, sessions, monkeypatch):
    await scheduling.create(contact.id, "Consulta", at(9))

    async def everything_free(*args, **kwargs):
        return None

    monkeypatch.setattr(scheduling, "_check", everything_free)
    with pytest.raises(SchedulingError, match="ocupado"):
        await scheduling.create(contact.id, "Consulta", at(9, 30))


async def add(sessions, *rows):
    async with sessions.begin() as session:
        session.add_all(rows)


async def test_yearly_holiday_closes_the_day(scheduling, google, contact, sessions):
    appointment, _ = await scheduling.create(contact.id, "Consulta", at(9))
    other, _ = await scheduling.create(contact.id, "Consulta", at(9, day=MONDAY + timedelta(days=7)))
    await add(sessions, Holiday(date=date(2020, 1, 7), name="Aniversário", repeats_yearly=True))
    with pytest.raises(SchedulingError, match="Aniversário"):
        await scheduling.free_slots("Consulta", MONDAY)
    with pytest.raises(SchedulingError, match="Aniversário"):
        await scheduling.create(contact.id, "Consulta", at(11))
    with pytest.raises(SchedulingError, match="Aniversário"):
        await scheduling.reschedule(contact.id, other.id, at(11))
    assert len(await scheduling.free_slots("Consulta", MONDAY + timedelta(days=14))) == 5
    assert (await scheduling.cancel(contact.id, appointment.id)).status == "cancelled"  # o que já existia pode ser cancelado


async def test_one_time_and_partial_holidays(scheduling, contact, sessions):
    slots = lambda values: [f"{s:%H:%M}" for s in values]  # noqa: E731
    await add(
        sessions, Holiday(date=date(2029, 1, 7), name="Só em 2029"),
        Holiday(date=MONDAY, name="Reunião", closed_from=time(10), closed_until=time(11)),
        Holiday(date=MONDAY + timedelta(days=7), name="Véspera", closed_from=time(11)),
        Holiday(date=MONDAY + timedelta(days=14), name="Manhã", closed_until=time(11)),
    )
    assert slots(await scheduling.free_slots("Consulta", MONDAY)) == ["09:00", "11:00"]
    assert slots(await scheduling.free_slots("Consulta", MONDAY + timedelta(days=7))) == ["09:00", "09:30", "10:00"]
    assert slots(await scheduling.free_slots("Consulta", MONDAY + timedelta(days=14))) == ["11:00"]
    with pytest.raises(SchedulingError, match="fechado das 10:00 às 11:00"):
        await scheduling.create(contact.id, "Consulta", at(10))


def test_prompt_lists_upcoming_holidays():
    holidays = [
        Holiday(date=date(2020, 12, 25), name="Natal", repeats_yearly=True), Holiday(date=date(2031, 6, 1), name="Longe"),
        Holiday(date=date(2020, 12, 24), name="Véspera", repeats_yearly=True, closed_from=time(12)),
    ]
    prompt = build_system_prompt(datetime(2030, 12, 1, 9, tzinfo=TZ), [], [], holidays)
    assert "quarta, 25/12/2030: fechado (Natal)" in prompt and "24/12/2030: fechado a partir das 12:00" in prompt
    assert "Longe" not in prompt


def test_prompt_warns_only_when_the_closed_period_is_reached():
    service, half = Service(name="Consulta", duration_minutes=60), Holiday(date=MONDAY, name="Véspera", closed_from=time(12))
    appointment = lambda hour: Appointment(starts_at=at(hour), ends_at=at(hour + 1))  # noqa: E731
    now = datetime(2030, 1, 6, 9, tzinfo=TZ)
    assert "ATENÇÃO" not in build_system_prompt(now, [], [], [half], [(appointment(11), service)])
    assert "ATENÇÃO" in build_system_prompt(now, [], [], [half], [(appointment(12), service)])


def test_subtract():
    assert subtract([(at(9), at(12))], (at(10), at(11))) == [(at(9), at(10)), (at(11), at(12))]
    assert subtract([(at(9), at(10))], (at(9), at(10))) == []
