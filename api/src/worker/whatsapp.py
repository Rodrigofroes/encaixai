"""Consome mensagens do WhatsApp e executa um turno do agente por contato."""

import asyncio
import base64
import binascii
import time
from uuid import UUID

import structlog

from src.agent.graph import Agent
from src.agent.guardrails import NOTICES, RESPECT, Guardrails, safe_reply
from src.db.dao import AgentRunDAO, ContactDAO, MessageDAO
from src.db.models import Contact, Message
from src.db.session import SessionFactory
from src.llm.router import AudioRejected, Transcriber
from src.logs import get_logger, mask_phone
from src.messaging.evolution_go import EvolutionClient
from src.messaging.rabbitmq import Delivery
from src.worker.events import IncomingMessage, ignored_shape, parse_message
from src.worker.outbox import Outbox, outbound, recipient

log = get_logger("whatsapp")
HANDOVER_LIMIT, HANDOVER_CHARS = 20, 3500
HANDOVER = "[Enquanto você estava parada, uma pessoa da equipe atendeu este cliente. O que foi dito:"
NOTICE = "[A equipe mudou a agenda pelo painel e o cliente já recebeu esta mensagem:"
HANDOVER_END = "Considere o que já foi combinado. A mensagem nova do cliente é esta:]"
APOLOGY = "Desculpe, tive um problema para responder agora. Pode me enviar sua mensagem de novo daqui a pouco?"
UNSUPPORTED = {
    "audio": "[O cliente enviou um áudio que não pôde ser transcrito. Peça que escreva.]",
    "image": "[O cliente enviou uma imagem, que você não consegue ver.]",
    "document": "[O cliente enviou um documento, que você não consegue abrir.]",
    "other": "[O cliente enviou uma mídia que você não consegue abrir.]",
}


def turn_text(message: Message) -> str:
    if message.type == "text":
        return message.content or ""
    if message.type == "audio" and message.transcription:
        return message.transcription
    return "\n".join(filter(None, (UNSUPPORTED[message.type], message.content)))


class WhatsAppHandler:
    def __init__(
        self, sessions: SessionFactory, agent: Agent, evolution: EvolutionClient, transcriber: Transcriber,
        outbox: Outbox, model_name: str, debounce_seconds: float,
        allowed_phones: frozenset[str], guardrails: Guardrails,
    ):
        self._sessions, self._agent, self._evolution = sessions, agent, evolution
        self._transcriber, self._outbox = transcriber, outbox
        self._model_name, self._debounce = model_name, debounce_seconds
        self._allowed, self._guardrails = allowed_phones, guardrails

    async def __call__(self, payload: dict, delivery: Delivery) -> None:
        if (written := parse_message(payload, own=True)) is not None:
            await self._store_team(written)
            return
        incoming = parse_message(payload)
        if incoming is None:
            log.info("evento ignorado", **ignored_shape(payload))
            return
        # Antes de gravar ou chamar o modelo. Um @lid sem número conhecido também fica de fora
        if not self._is_allowed(incoming):
            log.info("número fora da lista, ignorado", contact_phone_masked=mask_phone(incoming.phone))
            return
        with structlog.contextvars.bound_contextvars(
            correlation_id=incoming.wa_message_id, contact_phone_masked=mask_phone(incoming.phone)
        ):
            contact = await self._store(incoming)
            try:
                await asyncio.sleep(self._debounce)  # junta mensagens enviadas em sequência
                await self._turn(contact)
            except Exception:
                if delivery.is_last:
                    await self._give_up(contact)
                raise

    def _is_allowed(self, incoming: IncomingMessage) -> bool:
        return "*" in self._allowed or incoming.phone in self._allowed

    async def _store_team(self, written: IncomingMessage) -> None:
        """Mensagem do próprio número: só interessa quando uma pessoa assumiu a conversa."""
        saved = False
        if self._is_allowed(written):
            async with self._sessions.begin() as session:
                contact = await ContactDAO(session).find_paused(written.jid)
                if saved := contact is not None:
                    await MessageDAO(session).insert_team(
                        contact_id=contact.id, wa_message_id=written.wa_message_id, type=written.type,
                        content=written.text, media_mime=written.mimetype, sent_at=written.sent_at,
                    )
        log.info(
            "resposta da equipe gravada" if saved else "mensagem do próprio número ignorada",
            correlation_id=written.wa_message_id, contact_phone_masked=mask_phone(written.phone),
        )

    async def _store(self, incoming: IncomingMessage) -> Contact:
        is_audio = incoming.type == "audio"
        async with self._sessions.begin() as session:
            contact = await ContactDAO(session).upsert(incoming.jid, incoming.phone, incoming.name)
            message = await MessageDAO(session).insert_inbound(
                contact_id=contact.id, wa_message_id=incoming.wa_message_id, type=incoming.type, content=incoming.text,
                media_mime=incoming.mimetype, sent_at=incoming.sent_at, status="processing" if is_audio else "received",
            )
        if is_audio and message.status == "processing":  # também cobre a reentrega de um áudio que falhou
            transcription, error = await self._transcribe(incoming)
            async with self._sessions.begin() as session:
                await MessageDAO(session).set_status([message.id], "received", transcription=transcription, error=error)
        return contact

    async def _transcribe(self, incoming: IncomingMessage) -> tuple[str | None, str | None]:
        try:
            audio = base64.b64decode(incoming.audio_base64 or "", validate=True)
            return await self._transcriber.transcribe(audio, incoming.mimetype or ""), None
        except (AudioRejected, binascii.Error) as error:
            log.warning("áudio não transcrito", error=str(error))
            return None, str(error)

    async def _turn(self, contact: Contact) -> None:
        async with self._sessions.begin() as lock_session:
            await ContactDAO(lock_session).lock(contact.id)
            await self._outbox.flush(contact)  # resposta gravada por um turno que caiu antes de enviar
            async with self._sessions.begin() as session:
                pending = await MessageDAO(session).pending_inbound(contact.id)
                previous = await MessageDAO(session).last_reply(contact.id)
                paused = await self._leave_to_team(session, contact.id, pending)
            if not pending or paused:
                return  # outro evento do mesmo contato já respondeu, ou uma pessoa assumiu
            await self._mark_read(contact, pending)
            text = "\n".join(filter(None, map(turn_text, pending)))
            async with self._outbox.typing.show(recipient(contact)) as since:
                reply, agent_ran = await self._answer(contact.id, pending[-1], text, previous)
                async with self._sessions.begin() as session:
                    if agent_ran:  # numa mensagem barrada, o resumo da equipe fica para a próxima
                        await MessageDAO(session).mark_read_by_agent(contact.id)
                    await MessageDAO(session).set_status([m.id for m in pending], "processed")
                    session.add(outbound(contact, reply))
                await self._outbox.typing.pace(reply, since)
            await self._outbox.flush(contact, typed=True)
            log.info("turno concluído", messages=len(pending))

    async def _leave_to_team(self, session, contact_id: UUID, pending) -> bool:
        """Com o agente parado, guarda as mensagens para o resumo da volta, sem responder."""
        contact = await ContactDAO(session).get(contact_id)
        if contact.agent_paused_at is None:
            return False
        if pending:
            await MessageDAO(session).set_status([m.id for m in pending], "ignored", unread_by_agent=True)
            log.info("agente parado, mensagem só gravada", messages=len(pending))
        return True

    async def _handover(self, contact_id: UUID) -> str:
        """Resumo do que foi conversado com o agente parado, para ele não voltar perdido."""
        async with self._sessions() as session:
            recent = await MessageDAO(session).unread(contact_id, HANDOVER_LIMIT)
        unread, size = [], 0
        for message in reversed(recent):  # as mais novas primeiro, até o limite de tamanho
            size += len(turn_text(message)) + 1
            if size > HANDOVER_CHARS:
                break
            unread.insert(0, message)
        customer = "\n".join(turn_text(m) for m in unread if m.direction == "inbound")
        if customer and (await self._guardrails.check_input(customer)).category != "ok":
            unread = [m for m in unread if m.direction == "outbound"]  # o que é barrado não entra na memória do agente
        lines = [f"{'Cliente' if m.direction == 'inbound' else 'Equipe'}: {turn_text(m)}" for m in unread]
        # Só avisos do painel: ninguém chegou a parar o agente
        header = HANDOVER if any(m.by_team or m.direction == "inbound" for m in unread) else NOTICE
        return "\n".join([header, *lines, HANDOVER_END, ""]) if lines else ""

    async def _answer(self, contact_id: UUID, message: Message, text: str, previous: str) -> tuple[str, bool]:
        """A resposta e se o agente rodou."""
        started = time.monotonic()
        verdict = await self._guardrails.check_input(text, previous)
        if verdict.category == "ok":
            return await self._run_agent(contact_id, message, text), True
        log.warning("guardrail acionado", category=verdict.category, blocked=verdict.blocked)
        if not verdict.blocked:
            return f"{RESPECT}\n\n{await self._run_agent(contact_id, message, text, verdict.category)}", True
        # Não passa pelo agente: nada é executado nem entra na memória dele
        async with self._sessions.begin() as session:
            AgentRunDAO(session).add(
                message_id=message.id, contact_id=contact_id, model=self._model_name, guardrail=verdict.category,
                latency_ms=int((time.monotonic() - started) * 1000),
            )
        return NOTICES[verdict.category], False

    async def _mark_read(self, contact: Contact, pending) -> None:
        try:
            await self._evolution.mark_read(recipient(contact), [m.wa_message_id for m in pending])
        except Exception as error:  # cosmético: não pode impedir a resposta
            log.warning("leitura não marcada", error=str(error))

    async def _run_agent(self, contact_id: UUID, message: Message, text: str, guardrail: str | None = None) -> str:
        started = time.monotonic()
        text = await self._handover(contact_id) + text
        run = dict(message_id=message.id, contact_id=contact_id, model=self._model_name, guardrail=guardrail)
        try:
            reply = await self._agent.reply(str(contact_id), text, message.wa_message_id)
            run |= dict(prompt_tokens=reply.prompt_tokens, completion_tokens=reply.completion_tokens, tool_calls=reply.tool_calls)
            if problem := self._guardrails.output_problem(reply.text):
                log.warning("resposta barrada", problem=problem)
                run["guardrail"] = "+".join(filter(None, (guardrail, "output")))
                return safe_reply(reply.outcomes)
            return reply.text
        except Exception as error:
            run["error"] = f"{type(error).__name__}: {error}"[:1000]
            raise
        finally:
            run["latency_ms"] = int((time.monotonic() - started) * 1000)
            async with self._sessions.begin() as session:
                AgentRunDAO(session).add(**run)

    async def _give_up(self, contact: Contact) -> None:
        try:
            async with self._sessions.begin() as session:
                await ContactDAO(session).lock(contact.id)
                dao = MessageDAO(session)
                pending = await dao.pending_inbound(contact.id)
                if await self._leave_to_team(session, contact.id, pending) or not pending:
                    return
                await dao.set_status([m.id for m in pending], "failed", error="tentativas esgotadas")
                session.add(outbound(contact, APOLOGY))
            await self._outbox.flush(contact)
        except Exception:
            log.error("falha ao avisar o cliente", exc_info=True)


async def on_connected(_payload: dict, _delivery: Delivery) -> None:
    log.info("WhatsApp conectado")


async def on_logged_out(_payload: dict, _delivery: Delivery) -> None:
    log.error("WhatsApp desconectado: é preciso parear de novo")
