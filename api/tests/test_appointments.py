"""Agenda, clientes e feriados no painel; o aviso ao cliente sai pelo worker."""

from datetime import datetime, time, timedelta
from types import SimpleNamespace

import httpx
import pytest
from sqlalchemy import select

from src.api.main import create_app
from src.db.dao import AppointmentDAO, AppointmentNoticeDAO, ContactDAO
from src.db.models import Appointment, AppointmentNotice, BusinessHours, Contact, Message, Service
from src.messaging.evolution_go import EvolutionClient
from src.messaging.rabbitmq import CALENDAR_SYNC, Delivery
from src.services.appointments import AppointmentService
from src.services.scheduling import SchedulingService
from src.tools.calendar import GoogleCalendar
from src.worker.main import calendar_sync_handler
from src.worker.notices import Notifier, notice_text
from src.worker.outbox import Outbox
from src.worker.typing import Typing
from tests.fakes import FakeEvolution, FakeGoogle, sign_in
from tests.test_calendar_tools import TZ

FIRST = Delivery("q", 1, 8)
DAY = (datetime.now(TZ) + timedelta(days=4)).date()
NEXT = DAY + timedelta(days=1)


def at(day, hour, minute=0):
    return datetime.combine(day, time(hour, minute), TZ)


@pytest.fixture
async def world(settings, rabbit, sessions):
    app, google, evolution = create_app(settings, rabbit), FakeGoogle(), FakeEvolution()
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=httpx.MockTransport(google)) as google_http,
        httpx.AsyncClient(transport=httpx.MockTransport(evolution)) as evolution_http,
        httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="https://t/api/v1") as api,
    ):
        scheduling = SchedulingService(sessions, GoogleCalendar(google_http, google, "cal", TZ), rabbit, TZ)
        app.state.appointments = AppointmentService(sessions, scheduling, TZ)
        client = EvolutionClient(evolution_http, "http://evo", "chave-global")
        outbox = Outbox(sessions, client, Typing(client, 0, 0))
        handler = calendar_sync_handler(
            sessions, scheduling, outbox, Notifier(sessions, outbox, TZ, frozenset({"5511900000001", "5511900000002"})), TZ
        )
        async with sessions.begin() as session:
            service = Service(name="Corte", duration_minutes=30)
            people = [Contact(wa_jid=f"551190000000{n}@s.whatsapp.net", phone=f"551190000000{n}", name=name)
                      for n, name in ((1, "Ana Costa"), (2, "Bruno"), (3, None))]
            session.add_all([service, *people, *(BusinessHours(weekday=d, opens_at=time(9), closes_at=time(18)) for d in range(7))])
        await sign_in(api)

        async def work():
            """Entrega ao worker o que está na fila."""
            while rabbit.published:
                queue, payload = rabbit.published.pop(0)
                assert queue == CALENDAR_SYNC
                await handler(payload, FIRST)

        async def book(person=0, start=at(DAY, 10), **extra):
            body = {"contact_id": str(people[person].id), "service_id": str(service.id), "starts_at": start.isoformat()}
            return await api.post("/appointments", json=body | extra)

        yield SimpleNamespace(
            api=api, app=app, google=google, evolution=evolution, rabbit=rabbit, sessions=sessions, people=people,
            service=service, work=work, book=book, handler=handler, scheduling=scheduling,
        )


async def rows(world, model):
    async with world.sessions() as session:
        return (await session.scalars(select(model).order_by(model.created_at))).all()


def texts(world):
    return [m["text"] for m in world.evolution.sent]


async def test_create_waits_for_google_before_telling_the_customer(world):
    response = await world.book(attendee_name="Lucas")
    assert response.status_code == 201
    data = response.json()["data"]
    assert (data["sync_status"], data["notice"]["status"], data["notice"]["kind"]) == ("pending", "pending", "created")
    assert data["contact"]["name"] == "Ana Costa" and data["history"][0]["created_by"] == "user"
    assert world.google.events == {} and texts(world) == []
    world.google.fail_writes = 1
    with pytest.raises(Exception, match="503"):
        await world.work()
    assert texts(world) == []
    for _ in range(2):  # reentrega
        await world.handler({"appointment_id": data["id"]}, FIRST)
    assert len(texts(world)) == 1 and texts(world)[0].startswith("Olá, Ana! Seu horário de Corte (para Lucas) está marcado para ")
    data = (await world.api.get(f"/appointments/{data['id']}")).json()["data"]
    assert (data["sync_status"], data["notice"]["status"]) == ("synced", "sent")
    message, = await rows(world, Message)
    assert message.unread_by_agent  # o agente saberá do que se trata


async def test_reschedule_tells_day_time_and_reason_once(world):
    appointment_id = (await world.book()).json()["data"]["id"]
    await world.work()
    body = {"starts_at": at(NEXT, 11).isoformat(), "reason": "Feriado de Ano-Novo."}
    data = (await world.api.patch(f"/appointments/{appointment_id}", json=body)).json()["data"]
    assert data["starts_at"].startswith(NEXT.isoformat()) or data["starts_at"]
    await world.work()
    text = texts(world)[-1]
    assert f"era {_when(at(DAY, 10))}, e agora é {_when(at(NEXT, 11))}. Motivo: Feriado de Ano-Novo. Se não puder" in text
    assert world.google.events[appointment_id.replace("-", "")]["start"]["dateTime"] == at(NEXT, 11).isoformat()
    history = (await world.api.get(f"/appointments/{appointment_id}")).json()["data"]["history"]
    assert [(h["kind"], h["status"], h["reason"]) for h in history] == [
        ("rescheduled", "sent", "Feriado de Ano-Novo."), ("created", "sent", None),
    ]


def _when(value):
    from src.agent.prompt import format_datetime
    return format_datetime(value)


async def test_two_changes_before_sending_become_one_message(world):
    appointment_id = (await world.book()).json()["data"]["id"]
    await world.work()
    for hour in (11, 15):
        await world.api.patch(f"/appointments/{appointment_id}", json={"starts_at": at(NEXT, hour).isoformat(), "reason": "Obra"})
    await world.work()
    assert len(texts(world)) == 2
    assert f"era {_when(at(DAY, 10))}, e agora é {_when(at(NEXT, 15))}" in texts(world)[-1]
    assert [n.status for n in await rows(world, AppointmentNotice)] == ["sent", "superseded", "sent"]


async def test_customer_change_in_the_meantime_cancels_the_notice(world):
    created = (await world.book()).json()["data"]
    await world.work()
    await world.api.patch(f"/appointments/{created['id']}", json={"starts_at": at(NEXT, 11).isoformat(), "reason": "Obra"})
    appointment, = await rows(world, Appointment)
    await world.scheduling.cancel(appointment.contact_id, appointment.id)  # pelo agente
    await world.work()
    assert len(texts(world)) == 1 and (await rows(world, AppointmentNotice))[-1].status == "superseded"


async def test_phone_outside_the_list_is_not_messaged(world):
    created = (await world.book(2)).json()["data"]
    await world.work()
    assert texts(world) == []
    data = (await world.api.get(f"/appointments/{created['id']}")).json()["data"]
    assert (data["sync_status"], data["notice"]["status"]) == ("synced", "skipped")


async def test_refusals(world):
    created = (await world.book()).json()["data"]
    url = f"/appointments/{created['id']}"
    assert (await world.book(1)).status_code == 409  # ocupado no banco
    assert (await world.book(1, at(DAY, 20))).status_code == 409  # fora do expediente
    assert (await world.book(1, datetime.now(TZ).replace(second=0, microsecond=0) - timedelta(days=1))).status_code == 409
    world.google.busy = [{"start": at(DAY, 14).isoformat(), "end": at(DAY, 15).isoformat()}]
    assert (await world.api.patch(url, json={"starts_at": at(DAY, 14).isoformat(), "reason": "x"})).status_code == 409
    assert (await world.api.patch(url, json={"starts_at": at(DAY, 10).isoformat(), "reason": "x"})).status_code == 409  # o mesmo
    for body, field in (({"starts_at": "amanhã", "reason": "x"}, "starts_at"), ({"starts_at": at(DAY, 11).isoformat()}, "reason"),
                        ({"starts_at": at(DAY, 11).isoformat(), "reason": " "}, "reason")):
        response = await world.api.patch(url, json=body)
        assert response.status_code == 422 and response.json()["error"]["details"][0]["field"] == field
    bad = await world.api.post("/appointments", json={"contact_id": "x", "service_id": 1, "starts_at": 5})
    assert {d["field"] for d in bad.json()["error"]["details"]} == {"contact_id", "service_id", "starts_at"}
    world.google.fail_busy = True
    assert (await world.book(1, at(DAY, 16))).status_code == 503
    assert len(await rows(world, Appointment)) == 1 and len(await rows(world, AppointmentNotice)) == 1
    assert (await world.api.patch("/appointments/x", json={})).status_code == 404


async def test_queue_down_keeps_the_change_and_is_republished(world):
    world.rabbit.fail = True
    assert (await world.book()).status_code == 201
    async with world.sessions() as session:
        assert len(await AppointmentDAO(session).stale_unsynced(timedelta(minutes=45), timedelta(0))) == 1
        assert await AppointmentDAO(session).stale_unsynced(timedelta(minutes=45), timedelta(minutes=2)) == []
        assert await AppointmentNoticeDAO(session).stale(timedelta(0)) == []  # espera o Google primeiro


async def test_period_and_availability(world):
    created = (await world.book()).json()["data"]
    await world.work()
    await world.book(1, at(NEXT, 9))
    one = (await world.api.get(f"/appointments?from={DAY}&to={DAY}")).json()
    assert [row["id"] for row in one["data"]] == [created["id"]]
    assert (await world.api.get(f"/appointments?from={DAY}&to={NEXT}")).json()["meta"]["total"] == 2
    for query, field in ((f"from={NEXT}&to={DAY}", "to"), (f"from={DAY}", "to"), (f"from=2027-01-01&to=2027-12-31", "to"), ("from=x&to=y", "from")):
        response = await world.api.get(f"/appointments?{query}")
        assert response.status_code == 422 and response.json()["error"]["details"][0]["field"] == field
    free = (await world.api.get(f"/availability?date={DAY}&service_id={world.service.id}")).json()["data"]
    assert at(DAY, 9, 30).isoformat() in free and at(DAY, 10).isoformat() not in free
    moving = (await world.api.get(f"/availability?date={DAY}&appointment_id={created['id']}")).json()["data"]
    assert at(DAY, 10).isoformat() in moving
    assert (await world.api.get(f"/availability?date={DAY}")).status_code == 422
    await world.api.post("/holidays", json={"date": DAY.isoformat(), "name": "Folga"})
    assert (await world.api.get(f"/availability?date={DAY}&service_id={world.service.id}")).json()["data"] == []


async def test_holiday_lists_who_is_affected(world):
    for person, hour in ((0, 10), (1, 14)):
        await world.book(person, at(DAY, hour))
    await world.book(0, at(NEXT, 10))
    holiday = (await world.api.post("/holidays", json={"date": DAY.isoformat(), "name": "Folga", "closed_from": "12:00"})).json()["data"]
    assert holiday["affected_appointments"] == 1
    listed = (await world.api.get(f"/holidays/{holiday['id']}/appointments")).json()["data"]
    assert [row["contact"]["name"] for row in listed] == ["Bruno"]
    await world.api.patch(f"/appointments/{listed[0]['id']}", json={"starts_at": at(NEXT, 14).isoformat(), "reason": "Folga"})
    assert (await world.api.get("/holidays")).json()["data"][0]["affected_appointments"] == 0
    assert (await world.api.get("/holidays/x/appointments")).status_code == 404


async def test_customers(world):
    await world.book()
    async with world.sessions.begin() as session:
        session.add(Message(contact_id=world.people[1].id, wa_message_id="A", direction="inbound", type="text", content="oi", sent_at=datetime.now(TZ)))
    page = (await world.api.get("/contacts?per_page=2")).json()
    assert page["meta"]["total"] == 3 and page["data"][0]["name"] == "Bruno" and page["data"][0]["last_contact_at"]
    found = (await world.api.get("/contacts", params={"q": "(11) 90000-0001"})).json()["data"]
    assert [c["name"] for c in found] == ["Ana Costa"] and found[0]["next_appointment_at"]
    url = f"/contacts/{world.people[0].id}"
    data = (await world.api.patch(url, json={"name": " Ana  C. ", "notes": "Prefere manhã\nAlergia"})).json()["data"]
    assert (data["name"], data["notes"], len(data["appointments"])) == ("Ana C.", "Prefere manhã\nAlergia", 1)

    async def writes(name):
        async with world.sessions.begin() as session:
            await ContactDAO(session).upsert("5511900000001@s.whatsapp.net", "5511900000001", name)
        return (await world.api.get(url)).json()["data"]["name"]

    assert await writes("aninha 🔥") == "Ana C."  # o nome corrigido fica
    await world.api.patch(url, json={"name": None})
    assert await writes("aninha") == "aninha"
    for body in ({}, {"name": 1}, {"notes": "a" * 1001}, {"phone": "1"}):
        assert (await world.api.patch(url, json=body)).status_code == 422
    assert (await world.api.get("/contacts/x")).status_code == 404


async def test_login_is_required_and_google_is_optional(world):
    world.app.state.appointments = AppointmentService(world.sessions, None, TZ)
    assert (await world.api.get(f"/appointments?from={DAY}&to={DAY}")).status_code == 200
    assert (await world.book()).status_code == 503
    world.api.cookies.clear()
    for path in (f"/appointments?from={DAY}&to={DAY}", "/contacts", f"/availability?date={DAY}"):
        assert (await world.api.get(path)).status_code == 401


def test_notice_text_is_the_one_shown_in_the_panel():
    """Os mesmos textos estão em web/tests/lib.test.ts."""
    ana, service = Contact(name="Ana Costa"), Service(name="Corte")
    start = datetime(2027, 1, 2, 10, tzinfo=TZ)
    assert notice_text(ana, service, Appointment(starts_at=start), datetime(2027, 1, 1, 9, tzinfo=TZ), "Ano novo. ", TZ) == (
        "Olá, Ana! Precisamos mudar seu horário de Corte: era sexta, 01/01/2027 às 09:00, e agora é sábado, 02/01/2027 "
        "às 10:00. Motivo: Ano novo. Se não puder nesse horário, responda aqui que encontramos outro."
    )
    assert notice_text(Contact(name=None), service, Appointment(starts_at=start, attendee_name="Lucas"), None, None, TZ) == (
        "Olá! Seu horário de Corte (para Lucas) está marcado para sábado, 02/01/2027 às 10:00. Se precisar mudar, responda aqui."
    )
