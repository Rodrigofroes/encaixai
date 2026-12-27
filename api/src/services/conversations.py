"""Conversas do WhatsApp: consulta e parada do agente por contato."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from src.db.dao import AppointmentDAO, ContactDAO, MessageDAO
from src.db.models import Appointment, Contact, Message, Service, User
from src.db.session import SessionFactory
from src.errors import NotFound
from src.logs import get_logger, mask_phone
from src.services.reader import Reader

log = get_logger("conversations")
FILTERS = ("paused", "blocked")


@dataclass(frozen=True)
class Conversation:
    contact: Contact
    paused_by: str | None = None
    last_message: Message | None = None
    appointments: Sequence[tuple[Appointment, Service]] = ()


class ConversationService:
    def __init__(self, sessions: SessionFactory):
        self._sessions = sessions

    async def list_page(self, page: int, per_page: int, search: str, only: str | None) -> tuple[list[Conversation], int]:
        async with self._sessions() as session:
            rows, total = await ContactDAO(session).conversations(page, per_page, search, only)
        return [Conversation(contact, name, message) for contact, message, name in rows], total

    async def get(self, contact_id: UUID) -> Conversation:
        async with self._sessions() as session:
            contact = self._found(await ContactDAO(session).get(contact_id))
            user = await session.get(User, contact.agent_paused_by) if contact.agent_paused_by else None
            appointments = await AppointmentDAO(session).upcoming(contact_id, datetime.now(UTC))
        return Conversation(contact, user.name if user else None, appointments=appointments)

    async def messages(self, contact_id: UUID, page: int, per_page: int) -> tuple[Sequence[Message], int]:
        async with self._sessions() as session:
            self._found(await ContactDAO(session).get(contact_id))
            return await MessageDAO(session).page(contact_id, page, per_page)

    async def set_agent(self, contact_id: UUID, data: dict, user: User) -> Conversation:
        reader = Reader(data, ("agent_active",))
        active = reader.boolean("agent_active", True)
        if not reader.has("agent_active"):
            reader.fail("agent_active", "Campo obrigatório", "required")
        reader.finish()
        async with self._sessions.begin() as session:
            contact = self._found(await ContactDAO(session).get_for_update(contact_id))
            if active != (contact.agent_paused_at is None):  # repetir não troca quem parou nem o horário
                contact.agent_paused_at = None if active else datetime.now(UTC)
                contact.agent_paused_by = None if active else user.id
                log.info(
                    "agente voltou" if active else "agente parado", user_id=str(user.id),
                    contact_phone_masked=mask_phone(contact.phone),
                )
        return await self.get(contact_id)

    @staticmethod
    def _found(contact: Contact | None) -> Contact:
        if contact is None:
            raise NotFound("Conversa não encontrada")
        return contact
