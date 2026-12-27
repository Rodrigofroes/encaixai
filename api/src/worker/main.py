"""Worker. Uso: uv run --env-file .env python -m src.worker.main"""

import asyncio
import signal
from datetime import timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

from src.agent.graph import Agent
from src.agent.guardrails import CLASSIFIER_TIMEOUT, Guardrails
from src.agent.prompt import format_datetime, load_system_prompt
from src.agent.tools import build_tools
from src.config import get_settings
from src.db.dao import AppointmentDAO, AppointmentNoticeDAO, ContactDAO, DocumentDAO
from src.db.session import SessionFactory, create_engine, create_session_factory
from src.ingest.service import ingest_document
from src.llm.embeddings import EmbeddingsClient
from src.llm.router import Transcriber, create_chat_model
from src.logs import configure_logging, get_logger
from src.messaging.evolution_go import EvolutionClient, Instance
from src.messaging.rabbitmq import CALENDAR_SYNC, EVOLUTION_ARGS, KNOWLEDGE_INGEST, Delivery, PermanentError, Rabbit
from src.services.scheduling import SchedulingService
from src.tools.calendar import CalendarError, GoogleCalendar, ServiceAccountAuth
from src.worker.instance import InstanceWatcher, Stop
from src.worker.notices import Notifier
from src.worker.outbox import Outbox
from src.worker.typing import Typing
from src.worker.whatsapp import WhatsAppHandler, on_connected, on_logged_out

log = get_logger("worker")
RECONCILE_EVERY = 300  # segundos


def checkpoint_url(database_url: str) -> str:
    """O checkpointer usa psycopg direto e não entende o sufixo de driver do SQLAlchemy."""
    return database_url.replace("postgresql+psycopg://", "postgresql://", 1)


def read_id(payload: dict, key: str) -> UUID:
    try:
        return UUID(str(payload.get(key)))
    except ValueError:
        raise PermanentError(f"{key} inválido") from None


def calendar_sync_handler(
    sessions: SessionFactory, scheduling: SchedulingService, outbox: Outbox, notifier: Notifier, timezone: ZoneInfo
):
    async def handle(payload: dict, _delivery: Delivery) -> None:
        appointment_id = read_id(payload, "appointment_id")
        try:
            changed = await scheduling.sync(appointment_id)
        except CalendarError as error:
            if not error.retryable:
                raise PermanentError(str(error)) from error
            raise
        appointment, service = await scheduling.describe(appointment_id)
        if appointment is None:
            return
        async with sessions.begin() as session:
            contact = await ContactDAO(session).get(appointment.contact_id)
            await ContactDAO(session).lock(contact.id)
            # Marcado ou mudado pela equipe: vale o aviso dela. Já sincronizado: só reenvia o que não tenha saído antes
            if await notifier.prepare(appointment_id) or not changed:
                await outbox.flush(contact)
                return
            # No turno o cliente ouviu "estou confirmando"; aqui ele recebe a confirmação
            when = format_datetime(appointment.starts_at.astimezone(timezone))
            verb = "cancelado" if appointment.status == "cancelled" else "confirmado"
            await outbox.send(contact, f"Seu agendamento de {service.name}, {when}, foi {verb}.")

    return handle


def knowledge_handler(sessions: SessionFactory, embeddings: EmbeddingsClient):
    async def handle(payload: dict, _delivery: Delivery) -> None:
        await ingest_document(sessions, embeddings, read_id(payload, "document_id"))

    return handle


async def reconcile(sessions: SessionFactory, rabbit: Rabbit) -> None:
    """Republica o que ficou para trás se a fila estava fora do ar. Os consumidores são idempotentes."""
    async with sessions() as session:
        appointments = await AppointmentDAO(session).stale_unsynced(timedelta(minutes=45), never_tried=timedelta(minutes=2))
        notices = await AppointmentNoticeDAO(session).stale(timedelta(minutes=2))
        documents = await DocumentDAO(session).stale_unprocessed(timedelta(minutes=10))
    for appointment_id in {*appointments, *notices}:
        await rabbit.publish(CALENDAR_SYNC, {"appointment_id": str(appointment_id)})
    for document_id in documents:
        await rabbit.publish(KNOWLEDGE_INGEST, {"document_id": str(document_id)})


async def reconcile_forever(sessions: SessionFactory, rabbit: Rabbit) -> None:
    while True:
        try:
            await reconcile(sessions, rabbit)
        except Exception:
            log.error("reconciliação falhou", exc_info=True)
        await asyncio.sleep(RECONCILE_EVERY)


async def main() -> None:
    settings = get_settings()
    configure_logging(settings.log_level)
    settings.require(
        "database_url", "amqp_url", "evolution_global_api_key",
        "llm_api_key", "llm_model", "google_calendar_id", "google_service_account_file",
        "allowed_phones",  # obrigatória: uma falha ao ler o .env não pode liberar todos
    )
    if not settings.stt_model:
        log.warning("STT_MODEL vazio: áudios não serão transcritos")
    if "*" in settings.allowed_phones:
        log.warning("ALLOWED_PHONES=*: o agente responderá a todos")
    else:
        log.info("atendendo só os números permitidos", total=len(settings.allowed_phones))
    engine = create_engine(settings.database_url)
    sessions = create_session_factory(engine)
    rabbit = Rabbit(settings.amqp_url)
    transcriber = Transcriber(settings)
    pool = AsyncConnectionPool(
        checkpoint_url(settings.database_url), max_size=5, open=False,
        kwargs={"autocommit": True, "prepare_threshold": 0, "row_factory": dict_row},
    )
    stop = asyncio.Event()
    for name in (signal.SIGINT, signal.SIGTERM):
        asyncio.get_running_loop().add_signal_handler(name, stop.set)
    try:
        async with pool, httpx.AsyncClient() as http:
            checkpointer = AsyncPostgresSaver(pool)
            await checkpointer.setup()
            auth = ServiceAccountAuth(settings.google_service_account_file)
            calendar = GoogleCalendar(http, auth, settings.google_calendar_id, settings.timezone)
            embeddings = EmbeddingsClient(http, settings.embeddings_base_url, settings.embedding_model)
            scheduling = SchedulingService(sessions, calendar, rabbit, settings.timezone)

            async def system_prompt(contact_id: str) -> str:
                return await load_system_prompt(sessions, settings.timezone, UUID(contact_id))

            tools = build_tools(sessions, embeddings, scheduling, settings.timezone)
            agent = Agent(create_chat_model(settings), tools, checkpointer, system_prompt)
            evolution = EvolutionClient(http, settings.evolution_base_url, settings.evolution_global_api_key)
            outbox = Outbox(
                sessions, evolution, Typing(evolution, settings.typing_min_seconds, settings.typing_max_seconds)
            )
            notifier = Notifier(sessions, outbox, settings.timezone, settings.allowed_phones)
            guardrails = Guardrails(
                create_chat_model(settings, settings.guardrail_model, timeout=CLASSIFIER_TIMEOUT, max_retries=0),
                tool_names=[tool.name for tool in tools],
                secrets=(
                    settings.jwt_secret, settings.llm_api_key, settings.amqp_url, settings.database_url,
                    settings.evolution_global_api_key,
                ),
            )
            whatsapp = WhatsAppHandler(
                sessions, agent, evolution, transcriber, outbox, settings.llm_model, settings.debounce_seconds,
                settings.allowed_phones, guardrails,
            )

            async def subscribe(instance: Instance) -> list[Stop]:
                guardrails.protect(instance.token)
                stops: list[Stop] = []
                try:
                    for event, handler, attempts in (
                        ("message", whatsapp, 4), ("connected", on_connected, 5), ("loggedout", on_logged_out, 5),
                    ):
                        queue = f"{instance.id}.{event}"
                        stops.append(await rabbit.consume(queue, handler, max_attempts=attempts, arguments=EVOLUTION_ARGS))
                except Exception:
                    for stop_consuming in stops:  # sem isto, a próxima tentativa consumiria em dobro
                        await stop_consuming()
                    raise
                return stops

            await rabbit.consume(
                CALENDAR_SYNC, calendar_sync_handler(sessions, scheduling, outbox, notifier, settings.timezone),
                prefetch=1, max_attempts=8,  # um por vez: os avisos de um feriado saem espaçados
            )
            await rabbit.consume(KNOWLEDGE_INGEST, knowledge_handler(sessions, embeddings), prefetch=1)
            background = [
                asyncio.create_task(reconcile_forever(sessions, rabbit)),
                asyncio.create_task(InstanceWatcher(evolution, subscribe).run()),
            ]
            log.info("worker pronto")
            await stop.wait()
            for task in background:
                task.cancel()
    finally:
        await rabbit.close()
        await transcriber.close()
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
