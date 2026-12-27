"""Tools do agente. O cliente vem do thread_id, nunca de um argumento escolhido pelo modelo."""

from datetime import date, datetime
from uuid import UUID
from zoneinfo import ZoneInfo

from langchain_core.runnables import RunnableConfig
from langchain_core.tools import tool

from src.agent.prompt import format_datetime
from src.db.hybrid_search import hybrid_search
from src.db.models import Appointment
from src.db.session import SessionFactory
from src.llm.embeddings import EmbeddingsClient
from src.services.scheduling import SchedulingError, SchedulingService


def _contact_id(config: RunnableConfig) -> UUID:
    return UUID(config["configurable"]["thread_id"])


def _parse_uuid(raw: str) -> UUID:
    try:
        return UUID(raw)
    except ValueError:
        raise SchedulingError("agendamento_id inválido; use listar_agendamentos") from None


def build_tools(
    sessions: SessionFactory, embeddings: EmbeddingsClient, scheduling: SchedulingService, timezone: ZoneInfo
) -> list:
    def parse_start(raw: str) -> datetime:
        try:
            value = datetime.fromisoformat(raw)
        except ValueError:
            raise SchedulingError("Data inválida; use AAAA-MM-DDTHH:MM") from None
        return value.replace(tzinfo=timezone) if value.tzinfo is None else value.astimezone(timezone)

    def outcome(appointment: Appointment, action: str) -> str:
        when = format_datetime(appointment.starts_at.astimezone(timezone))
        if appointment.sync_status == "synced":
            return f"CONFIRMADO: {action} para {when}."
        return f"PENDENTE: {action} para {when} registrado, aguardando a agenda. O cliente será avisado quando confirmar."

    @tool
    async def buscar_conhecimento(pergunta: str) -> str:
        """Busca informações do negócio (serviços, pagamento, endereço, políticas) na base de conhecimento."""
        embedding = await embeddings.query(pergunta)
        async with sessions() as session:
            hits = await hybrid_search(session, pergunta, embedding, limit=5)
        return "\n\n---\n\n".join(f"[{h.heading or h.filename}]\n{h.content}" for h in hits) or "Nada encontrado."

    @tool
    async def consultar_disponibilidade(servico: str, data: str) -> str:
        """Lista os horários livres de um serviço em um dia. data no formato AAAA-MM-DD."""
        try:
            day = date.fromisoformat(data)
        except ValueError:
            return "ERRO: data inválida; use AAAA-MM-DD"
        try:
            slots = await scheduling.free_slots(servico, day)
        except SchedulingError as error:
            return f"ERRO: {error}"
        return "Livres: " + ", ".join(f"{s:%H:%M}" for s in slots) if slots else "Nenhum horário livre nesse dia."

    @tool
    async def criar_agendamento(servico: str, inicio: str, config: RunnableConfig, para_quem: str = "") -> str:
        """Agenda um serviço após a confirmação do cliente. inicio no horário local: AAAA-MM-DDTHH:MM.

        para_quem: só quando o atendimento é para outra pessoa; o nome dito pelo cliente, ex.: "Lucas".
        Inclua o parentesco só se ele já disse, ex.: "João (irmão)"; não pergunte.
        """
        try:
            appointment, service = await scheduling.create(_contact_id(config), servico, parse_start(inicio), para_quem)
        except SchedulingError as error:
            return f"ERRO: {error}"
        return outcome(appointment, f"agendamento de {service.name}")

    @tool
    async def listar_agendamentos(config: RunnableConfig) -> str:
        """Lista os próximos agendamentos do cliente, com o id usado para remarcar ou cancelar."""
        rows = await scheduling.upcoming(_contact_id(config))
        return "\n".join(
            f"id={a.id} | {s.name} | {format_datetime(a.starts_at.astimezone(timezone))}"
            + (f" | para {a.attendee_name}" if a.attendee_name else "")
            for a, s in rows
        ) or "O cliente não tem agendamentos futuros."

    @tool
    async def remarcar_agendamento(agendamento_id: str, novo_inicio: str, config: RunnableConfig) -> str:
        """Muda o horário de um agendamento do cliente. novo_inicio no horário local: AAAA-MM-DDTHH:MM."""
        try:
            appointment, service = await scheduling.reschedule(
                _contact_id(config), _parse_uuid(agendamento_id), parse_start(novo_inicio)
            )
        except SchedulingError as error:
            return f"ERRO: {error}"
        return outcome(appointment, f"remarcação de {service.name}")

    @tool
    async def cancelar_agendamento(agendamento_id: str, config: RunnableConfig) -> str:
        """Cancela um agendamento do cliente após a confirmação dele."""
        try:
            appointment = await scheduling.cancel(_contact_id(config), _parse_uuid(agendamento_id))
        except SchedulingError as error:
            return f"ERRO: {error}"
        return "CONFIRMADO: agendamento cancelado." if appointment.sync_status == "synced" else (
            "PENDENTE: cancelamento registrado, aguardando a agenda. O cliente será avisado."
        )

    return [
        buscar_conhecimento, consultar_disponibilidade, criar_agendamento,
        listar_agendamentos, remarcar_agendamento, cancelar_agendamento,
    ]
