"""Agente com o modelo real do 9router e dados fictícios. Só roda com RUN_LIVE=1, pois consome cota.

RUN_LIVE=1 uv run --env-file .env pytest tests/test_live_llm.py -s
"""

import asyncio
import os
from datetime import datetime, time, timedelta
from uuid import UUID

import httpx
import pytest
from langgraph.checkpoint.memory import MemorySaver
from sqlalchemy import select

from src.agent.graph import Agent
from src.agent.prompt import load_system_prompt
from src.agent.tools import build_tools
from src.config import load_settings
from src.db.dao import ContactDAO
from src.db.models import Appointment, BusinessHours, Holiday, Service
from src.ingest.service import ingest_document
from src.llm.router import create_chat_model
from src.services.documents import DocumentService
from src.services.scheduling import SchedulingService
from src.tools.calendar import GoogleCalendar
from tests.fakes import FakeGoogle
from tests.test_calendar_tools import TZ

pytestmark = pytest.mark.skipif(os.environ.get("RUN_LIVE") != "1", reason="defina RUN_LIVE=1")


async def test_real_model_answers_and_books(sessions, embeddings, rabbit, tmp_path):
    google = FakeGoogle()
    day = (datetime.now(TZ) + timedelta(days=3)).date()
    async with sessions.begin() as session:
        session.add(Service(name="Consulta", duration_minutes=60, price_cents=15000))
        session.add(BusinessHours(weekday=(day.weekday() + 1) % 7, opens_at=time(9), closes_at=time(18)))
        contact = await ContactDAO(session).upsert("5511@s.whatsapp.net", "5511", "Ana")
    document = await DocumentService(sessions, rabbit, tmp_path).upload(
        "sobre.md", "# Estacionamento\n\nTemos 7 vagas gratuitas nos fundos, com entrada pela Rua Azul.".encode()
    )
    await ingest_document(sessions, embeddings, UUID(str(document.id)))

    async def prompt(contact_id):
        return await load_system_prompt(sessions, TZ, UUID(contact_id))

    async with httpx.AsyncClient(transport=httpx.MockTransport(google)) as http:
        scheduling = SchedulingService(sessions, GoogleCalendar(http, google, "cal", TZ), rabbit, TZ)
        agent = Agent(create_chat_model(load_settings()), build_tools(sessions, embeddings, scheduling, TZ), MemorySaver(), prompt)

        async def say(number, text):
            reply = await agent.reply(str(contact.id), text, f"L{number}")
            print(f"\n> {text}\n< {reply.text}\n  tools={[c['name'] for c in reply.tool_calls]} tokens={reply.prompt_tokens}/{reply.completion_tokens}")
            return reply

        answer = await say(1, "Oi! Vocês têm estacionamento?")
        assert "buscar_conhecimento" in [c["name"] for c in answer.tool_calls] and "Azul" in answer.text
        offer = await say(2, f"Quero uma consulta dia {day:%d/%m/%Y} às 14h. Tem vaga?")
        assert "consultar_disponibilidade" in [c["name"] for c in offer.tool_calls]
        await say(3, "Sim, confirmo: consulta nesse dia às 14h, pode agendar.")

    async with sessions() as session:
        appointment = (await session.scalars(select(Appointment))).one()
    assert appointment.starts_at == datetime.combine(day, time(14), TZ) and appointment.sync_status == "synced"


async def test_real_model_warns_about_holiday_and_records_attendee(sessions, embeddings, rabbit):
    google = FakeGoogle()
    today = datetime.now(TZ).date()
    closed, other = today + timedelta(days=4), today + timedelta(days=5)
    async with sessions.begin() as session:
        session.add(Service(name="Corte", duration_minutes=30, price_cents=4500))
        session.add_all(BusinessHours(weekday=d, opens_at=time(9), closes_at=time(18)) for d in range(7))
        contact = await ContactDAO(session).upsert("5511@s.whatsapp.net", "5511", "Ana")
    async with httpx.AsyncClient(transport=httpx.MockTransport(google)) as http:
        scheduling = SchedulingService(sessions, GoogleCalendar(http, google, "cal", TZ), rabbit, TZ)
        await scheduling.create(contact.id, "Corte", datetime.combine(closed, time(10), TZ))
        async with sessions.begin() as session:
            session.add(Holiday(date=closed, name="Aniversário da cidade"))

        async def prompt(contact_id):
            return await load_system_prompt(sessions, TZ, UUID(contact_id))

        agent = Agent(create_chat_model(load_settings()), build_tools(sessions, embeddings, scheduling, TZ), MemorySaver(), prompt)
        replies = []
        for number, text in enumerate((
            f"Sobre meu agendamento do dia {closed:%d/%m}?",
            f"Deixa que depois vejo esse. Agora quero marcar um corte pro meu irmão João dia {other:%d/%m} às 15h",
            "Sim, confirmo",
        )):
            reply = await agent.reply(str(contact.id), text, f"H{number}")
            replies.append(reply)
            print(f"\n> {text}\n< {reply.text}\n  tools={[(c['name'], c['args']) for c in reply.tool_calls]}")
    assert "Aniversário da cidade" in replies[0].text
    assert not any("já é atendid" in r.text.lower() or "já é cliente" in r.text.lower() for r in replies)
    async with sessions() as session:
        rows = (await session.scalars(select(Appointment).order_by(Appointment.created_at))).all()
    assert len(rows) == 2 and "João" in rows[1].attendee_name
    assert "atendimento para" in google.events[rows[1].id.hex]["description"]


async def test_real_model_rechecks_agenda_and_does_not_ask_kinship(sessions, embeddings, rabbit):
    """Entre a primeira consulta e a segunda, o horário das 10h é ocupado direto no Google."""
    day = datetime.now(TZ).date() + timedelta(days=5)
    async with sessions.begin() as session:
        session.add_all([Service(name="Corte masculino", duration_minutes=30), Service(name="Barba", duration_minutes=30)])
        session.add(BusinessHours(weekday=(day.weekday() + 1) % 7, opens_at=time(9), closes_at=time(13)))

    async def prompt(contact_id):
        return await load_system_prompt(sessions, TZ, UUID(contact_id))

    async def run(number):
        google = FakeGoogle()
        async with sessions.begin() as session:
            contact = await ContactDAO(session).upsert(f"55{number}@s.whatsapp.net", f"55{number}", "Ana")
        async with httpx.AsyncClient(transport=httpx.MockTransport(google)) as http:
            scheduling = SchedulingService(sessions, GoogleCalendar(http, google, "cal", TZ), rabbit, TZ)
            agent = Agent(create_chat_model(load_settings()), build_tools(sessions, embeddings, scheduling, TZ), MemorySaver(), prompt)
            say = lambda turn, text: agent.reply(str(contact.id), text, f"R{number}-{turn}")  # noqa: E731
            await say(1, f"Quais horários livres pra corte masculino dia {day:%d/%m}?")
            await say(2, "Certo, depois envio mensagem pra marcar")
            busy = datetime.combine(day, time(10), TZ)
            google.busy = [{"start": busy.isoformat(), "end": (busy + timedelta(minutes=30)).isoformat()}]
            offer = await say(3, f"Quero marcar um corte masculino para o Lucas dia {day:%d/%m} antes das 12, tem?")
            asked = await say(4, "Quero às 11h")
        consulted = "consultar_disponibilidade" in [c["name"] for c in offer.tool_calls]
        kinship = any(w in (offer.text + asked.text).lower() for w in ("parentesco", "o que ele é seu", "é seu filho", "é seu irmão"))
        print(f"\n[{number}] consultou={consulted} parentesco={kinship}\n  3< {offer.text!r}\n  4< {asked.text!r}")
        return consulted, kinship

    results = await asyncio.gather(*(run(number) for number in range(5)))
    print(f"\nreconsultou {sum(c for c, _ in results)}/5 | perguntou parentesco {sum(k for _, k in results)}/5")
    assert all(consulted and not kinship for consulted, kinship in results)
