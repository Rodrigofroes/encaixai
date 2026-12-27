"""Envio de respostas: grava antes de enviar, para que uma queda não perca nem duplique a mensagem."""

import secrets
from datetime import UTC, datetime

from src.db.dao import MessageDAO
from src.db.models import Contact, Message
from src.db.session import SessionFactory
from src.logs import get_logger
from src.messaging.evolution_go import EvolutionClient, EvolutionRejected
from src.worker.typing import Typing

log = get_logger("outbox")


def new_message_id() -> str:
    return "3EB0" + secrets.token_hex(9).upper()


def recipient(contact: Contact) -> str:
    return contact.wa_jid if contact.wa_jid.endswith("@lid") else contact.phone


def outbound(contact: Contact, text: str) -> Message:
    return Message(
        contact_id=contact.id, wa_message_id=new_message_id(), direction="outbound", type="text",
        content=text, status="processing", sent_at=datetime.now(UTC),
    )


class Outbox:
    def __init__(self, sessions: SessionFactory, evolution: EvolutionClient, typing: Typing):
        self._sessions, self._evolution, self.typing = sessions, evolution, typing

    async def flush(self, contact: Contact, typed: bool = False) -> None:
        """Envia o que está gravado e ainda não saiu. Chamar com o lock do contato.

        typed: quem chamou já mostrou "digitando" pelo tempo certo.
        """
        async with self._sessions() as session:
            pending = await MessageDAO(session).unsent_outbound(contact.id)
        for message in pending:
            if not typed:
                async with self.typing.show(recipient(contact)) as since:
                    await self.typing.pace(message.content, since)
            try:
                accepted_id = await self._evolution.send_text(recipient(contact), message.content, message.wa_message_id)
            except EvolutionRejected as error:
                # Não pode travar as próximas respostas do contato
                log.error("mensagem recusada", message_id=str(message.id), error=str(error))
                async with self._sessions.begin() as session:
                    await MessageDAO(session).set_status([message.id], "failed", error=str(error))
                continue
            async with self._sessions.begin() as session:
                await MessageDAO(session).set_status([message.id], "sent", wa_message_id=accepted_id, sent_at=datetime.now(UTC))

    async def send(self, contact: Contact, text: str) -> None:
        async with self._sessions.begin() as session:
            session.add(outbound(contact, text))
        await self.flush(contact)
