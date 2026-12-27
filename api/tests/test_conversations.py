"""Rotas de conversas e parada do agente contra o Postgres real."""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

import httpx
import pytest

from src.api.main import create_app
from src.db.dao import ContactDAO
from src.db.models import AgentRun, Appointment, Message, Service
from tests.fakes import sign_in

NOW = datetime.now(UTC)


@pytest.fixture
async def api(settings, rabbit, sessions):
    app = create_app(settings, rabbit)
    async with app.router.lifespan_context(app), httpx.AsyncClient(
        transport=httpx.ASGITransport(app), base_url="https://t/api/v1"
    ) as client:
        await sign_in(client)
        yield client


async def talk(sessions, phone, name, *messages, **run):
    """messages: (minutos atrás, campos)."""
    async with sessions.begin() as session:
        contact = await ContactDAO(session).upsert(f"{phone}@s.whatsapp.net", phone, name)
        for minutes, values in messages:
            session.add(Message(**{
                "contact_id": contact.id, "wa_message_id": uuid4().hex, "direction": "inbound", "type": "text",
                "status": "processed", "sent_at": NOW - timedelta(minutes=minutes),
            } | values))
        if run:
            session.add(AgentRun(contact_id=contact.id, model="m", **run))
        return str(contact.id)


async def test_list_search_filters_and_pages(api, sessions):
    ana = await talk(sessions, "5511900000001", "Ana 100%", (9, {"content": "oi"}), (1, {"content": "última"}))
    bia = await talk(sessions, "5511900000002", "Bia", (5, {"content": "x"}), guardrail="offense+output")
    await talk(sessions, "5511900000003", "Sem mensagem")
    await talk(sessions, "5511900000004", "Caio", (7, {"content": "y"}), guardrail="output")

    async def names(query=""):
        response = await api.get(f"/conversations{query}")
        assert response.status_code == 200, response.text
        return [row["name"] for row in response.json()["data"]]

    body = (await api.get("/conversations?per_page=2")).json()
    assert [r["name"] for r in body["data"]] == ["Ana 100%", "Bia"]
    assert body["data"][0]["last_message"]["text"] == "última"
    assert body["meta"] == {"total": 3, "page": 1, "per_page": 2, "total_pages": 2}
    assert await names("?per_page=2&page=2") == ["Caio"]
    assert await names("?q=ANA") == ["Ana 100%"] and await names("?q=%25") == ["Ana 100%"]
    assert await names("?q=(11) 90000-0002".replace(" ", "%20")) == ["Bia"] and await names("?q=zzz") == []
    assert await names("?filter=blocked") == ["Bia"] and await names("?filter=paused") == []
    await api.patch(f"/conversations/{ana}", json={"agent_active": False})
    assert await names("?filter=paused") == ["Ana 100%"]
    assert bia != ana
    for bad in ("?filter=x", "?page=0", "?per_page=101", "?q=" + "a" * 101, "?q=%00"):
        assert (await api.get(f"/conversations{bad}")).status_code == 422


async def test_pause_and_resume(api, sessions):
    contact = await talk(sessions, "5511900000001", "Ana", (1, {"content": "oi"}))
    url = f"/conversations/{contact}"
    assert (await api.get(url)).json()["data"]["agent"] == {"active": True, "paused_at": None, "paused_by": None}
    first = (await api.patch(url, json={"agent_active": False})).json()["data"]["agent"]
    assert first["active"] is False and first["paused_by"] == "user"
    await sign_in(api, "admin")
    assert (await api.patch(url, json={"agent_active": False})).json()["data"]["agent"] == first  # repetir não muda
    for _ in range(2):
        assert (await api.patch(url, json={"agent_active": True})).json()["data"]["agent"]["active"] is True
    for bad in ({}, {"agent_active": "não"}, {"agent_active": None}, {"agent_active": True, "x": 1}):
        assert (await api.patch(url, json=bad)).status_code == 422
    for missing in (uuid4(), "abc"):
        for call in (api.get(f"/conversations/{missing}"), api.get(f"/conversations/{missing}/messages"),
                     api.patch(f"/conversations/{missing}", json={"agent_active": True})):
            assert (await call).status_code == 404


async def test_messages_and_detail(api, sessions):
    contact = await talk(
        sessions, "5511900000001", "Ana", (3, {"content": "oi"}), (2, {"content": "olá", "direction": "outbound"}),
        (1, {"content": "aqui é a Bia", "direction": "outbound", "by_team": True}),
        (0, {"type": "audio", "transcription": "fala"}),
    )
    async with sessions.begin() as session:
        service = Service(name="Barba", duration_minutes=30)
        session.add(service)
        await session.flush()
        start = NOW + timedelta(days=1)
        session.add(Appointment(contact_id=contact, service_id=service.id, starts_at=start, ends_at=start + timedelta(minutes=30), attendee_name="Lucas"))
    body = (await api.get(f"/conversations/{contact}/messages?per_page=3")).json()
    assert [(m["author"], m["text"]) for m in body["data"]] == [("customer", "fala"), ("team", "aqui é a Bia"), ("agent", "olá")]
    assert body["meta"]["total"] == 4
    appointment, = (await api.get(f"/conversations/{contact}")).json()["data"]["appointments"]
    assert (appointment["service"], appointment["attendee_name"], appointment["sync_status"]) == ("Barba", "Lucas", "pending")
