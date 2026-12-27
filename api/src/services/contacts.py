"""Clientes: entram sozinhos ao escrever no WhatsApp; aqui são consultados e corrigidos."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from src.db.dao import AppointmentDAO, ContactDAO
from src.db.models import Appointment, Contact, Service
from src.db.session import SessionFactory
from src.errors import NotFound
from src.services.reader import Reader


@dataclass(frozen=True)
class Customer:
    contact: Contact
    last_contact_at: datetime | None = None
    next_appointment_at: datetime | None = None
    appointments: Sequence[tuple[Appointment, Service]] = ()


class ContactService:
    def __init__(self, sessions: SessionFactory):
        self._sessions = sessions

    async def list_page(self, page: int, per_page: int, search: str) -> tuple[list[Customer], int]:
        async with self._sessions() as session:
            rows, total = await ContactDAO(session).customers(datetime.now(UTC), page, per_page, search)
        return [Customer(*row) for row in rows], total

    async def get(self, contact_id: UUID) -> Customer:
        async with self._sessions() as session:
            rows, _ = await ContactDAO(session).customers(datetime.now(UTC), 1, 1, contact_id=contact_id)
            if not rows:
                raise NotFound("Cliente não encontrado")
            return Customer(*rows[0], appointments=await AppointmentDAO(session).of_contact(contact_id, 50))

    async def update(self, contact_id: UUID, data: dict) -> Customer:
        reader = Reader(data, ("name", "notes"))
        name, notes = reader.text("name", 100, required=False), reader.paragraph("notes", 1000)
        if not data:
            reader.fail("body", "Envie ao menos um campo", "required")
        reader.finish()
        async with self._sessions.begin() as session:
            contact = await ContactDAO(session).get_for_update(contact_id)
            if contact is None:
                raise NotFound("Cliente não encontrado")
            if reader.has("name") and name != contact.name:
                # Sem nome, volta a valer o do WhatsApp na próxima mensagem
                contact.name, contact.name_edited = name, name is not None
            if reader.has("notes"):
                contact.notes = notes
        return await self.get(contact_id)
