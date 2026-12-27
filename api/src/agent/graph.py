"""Grafo do agente: modelo <-> tools, com memória por contato no Postgres."""

import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

from langchain_core.language_models import BaseChatModel
from langchain_core.messages.ai import add_usage
from langchain_core.messages import AIMessage, AnyMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_core.runnables import RunnableConfig
from langgraph.graph import START, StateGraph
from langgraph.prebuilt import ToolNode, tools_condition

from src.agent.state import AgentState
from src.logs import get_logger

log = get_logger("agent")

HISTORY_LIMIT = 40
MAX_STEPS = 16
EXPIRED = "Consulta vencida: os horários podem ter mudado. Consulte de novo antes de oferecer."
RECHECK = """
ATENÇÃO: você ia oferecer horários sem consultar a agenda agora, e eles podem estar ocupados. Se for oferecer horários, chame consultar_disponibilidade antes, para cada dia. Se não for preciso, responda sem citar horários livres."""
ASK_DAY = "Para qual serviço e dia você prefere? Assim eu consulto os horários livres na hora."

_TIME = re.compile(r"\b([01]?\d|2[0-3])(?:\s?h(?:oras?\b)?\s?([0-5]\d)?|:([0-5]\d))(?!\w)", re.I)
_OFFER = re.compile(r"\b(livres?|dispon[ií]ve(l|is)|vagas?|tenho|temos|posso (te )?oferecer)\b", re.I)


def clean_history(messages: list[AnyMessage], limit: int = HISTORY_LIMIT) -> list[AnyMessage]:
    """Histórico válido para o provedor.

    Um turno interrompido deixa chamadas de tool sem resposta, o que a API recusa; elas são
    descartadas. O corte por tamanho sempre começa numa mensagem do cliente.
    """
    answered = {m.tool_call_id for m in messages if isinstance(m, ToolMessage)}
    kept, valid_calls = [], set()
    for message in messages:
        if isinstance(message, AIMessage) and message.tool_calls:
            ids = {call["id"] for call in message.tool_calls}
            if not ids <= answered:
                continue
            valid_calls |= ids
        if isinstance(message, ToolMessage) and message.tool_call_id not in valid_calls:
            continue
        kept.append(message)
    starts = [i for i, m in enumerate(kept) if isinstance(m, HumanMessage)]
    recent = [i for i in starts if len(kept) - i <= limit]
    begin = recent[0] if recent else (starts[-1] if starts else 0)
    return kept[begin:]


def expire_availability(messages: list[AnyMessage]) -> list[AnyMessage]:
    """Esconde os horários consultados em mensagens anteriores: podem já estar ocupados."""
    last = max((i for i, m in enumerate(messages) if isinstance(m, HumanMessage)), default=0)
    return [
        m.model_copy(update={"content": EXPIRED})
        if i < last and isinstance(m, ToolMessage) and m.name == "consultar_disponibilidade" else m
        for i, m in enumerate(messages)
    ]


def _times(text: str) -> set[str]:
    """Horários citados, no mesmo formato: "9h", "9h30" e "09:30"."""
    return {f"{int(hour):02}:{a or b or '00'}" for hour, a, b in _TIME.findall(text)}


def offers_unchecked_times(reply: AIMessage, messages: list[AnyMessage]) -> bool:
    """A resposta oferece horários que não vieram de uma consulta feita neste turno?

    O modelo às vezes copia os que ele mesmo ofereceu dias antes. Expediente, o que o cliente disse e o
    resultado das outras ferramentas são fontes válidas; respostas antigas do agente, não.
    """
    if reply.tool_calls:
        return False
    last = max((i for i, m in enumerate(messages) if isinstance(m, HumanMessage)), default=0)
    if any(isinstance(m, ToolMessage) and m.name == "consultar_disponibilidade" for m in messages[last:]):
        return False
    known = set().union(*(_times(str(m.text)) for m in messages if not isinstance(m, AIMessage)))
    unknown = _times(str(reply.text)) - known
    return len(unknown) > 1 or bool(unknown and _OFFER.search(str(reply.text)))


@dataclass
class AgentReply:
    text: str
    prompt_tokens: int = 0
    completion_tokens: int = 0
    tool_calls: list[dict] = field(default_factory=list)
    outcomes: list[str] = field(default_factory=list)  # resultado das ações que mudaram a agenda


class Agent:
    def __init__(self, model: BaseChatModel, tools: list, checkpointer, system_prompt: Callable[[str], Awaitable[str]]):
        """system_prompt recebe o thread_id, que é o id do contato."""
        bound = model.bind_tools(tools)

        async def call_model(state: AgentState, config: RunnableConfig):
            messages = [SystemMessage(await system_prompt(config["configurable"]["thread_id"])), *expire_availability(clean_history(state["messages"]))]
            reply = await bound.ainvoke(messages)
            if offers_unchecked_times(reply, messages):
                log.warning("resposta oferecia horários sem consulta; refazendo")
                spent = reply.usage_metadata
                messages[0] = SystemMessage(messages[0].content + RECHECK)
                reply = await bound.ainvoke(messages)
                if offers_unchecked_times(reply, messages):
                    log.warning("segunda resposta também sem consulta; pedindo o dia ao cliente")
                    reply = AIMessage(ASK_DAY, usage_metadata=reply.usage_metadata)
                # A resposta descartada não vai para a memória, mas foi cobrada
                reply = reply.model_copy(update={"usage_metadata": add_usage(spent, reply.usage_metadata)})
            return {"messages": [reply]}

        graph = StateGraph(AgentState)
        graph.add_node("model", call_model)
        graph.add_node("tools", ToolNode(tools))
        graph.add_edge(START, "model")
        graph.add_conditional_edges("model", tools_condition)
        graph.add_edge("tools", "model")
        self._graph = graph.compile(checkpointer=checkpointer)

    async def reply(self, thread_id: str, text: str, message_id: str) -> AgentReply:
        # O id evita duplicar a mensagem no histórico quando o turno é repetido
        state = await self._graph.ainvoke(
            {"messages": [HumanMessage(text, id=message_id)]},
            {"configurable": {"thread_id": thread_id}, "recursion_limit": MAX_STEPS},
        )
        messages = state["messages"]
        start = max(i for i, m in enumerate(messages) if m.id == message_id)
        turn = [m for m in messages[start:] if isinstance(m, AIMessage)]
        reply = AgentReply(text=str(turn[-1].text).strip() if turn else "")
        for message in turn:
            usage = message.usage_metadata or {}
            reply.prompt_tokens += usage.get("input_tokens", 0)
            reply.completion_tokens += usage.get("output_tokens", 0)
            reply.tool_calls += [{"name": c["name"], "args": c["args"]} for c in message.tool_calls]
        reply.outcomes = [
            str(m.content) for m in messages[start:]
            if isinstance(m, ToolMessage) and str(m.content).startswith(("CONFIRMADO:", "PENDENTE:"))
        ]
        if not reply.text:
            raise RuntimeError("O modelo não devolveu texto")
        return reply
