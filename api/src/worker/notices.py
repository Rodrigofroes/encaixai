"""Avisa o cliente do que a equipe marcou ou mudou pelo painel."""

from datetime import datetime
from uuid import UUID
from zoneinfo import ZoneInfo

from src.agent.prompt import format_datetime
from src.db.dao import AppointmentDAO, AppointmentNoticeDAO, ContactDAO, ServiceDAO
from src.db.models import Appointment, Contact, Service
from src.db.session import SessionFactory
from src.logs import get_logger, mask_phone
from src.worker.outbox import Outbox, outbound

log = get_logger("notices")


def notice_text(
    contact: Contact, service: Service, appointment: Appointment, previous: datetime | None, reason: str | None,
    timezone: ZoneInfo,
) -> str:
    """O painel mostra este texto antes de enviar: mudou aqui, mudar em web/src/lib/notice.ts."""
    name = (contact.name or "").split()
    hello = f"Olá, {name[0]}!" if name else "Olá!"
    what = service.name + (f" (para {appointment.attendee_name})" if appointment.attendee_name else "")
    when = format_datetime(appointment.starts_at.astimezone(timezone))
    if previous is None:
        return f"{hello} Seu horário de {what} está marcado para {when}. Se precisar mudar, responda aqui."
    why = f" Motivo: {reason.rstrip('. ')}." if reason else ""
    return (
        f"{hello} Precisamos mudar seu horário de {what}: era {format_datetime(previous.astimezone(timezone))}, "
        f"e agora é {when}.{why} Se não puder nesse horário, responda aqui que encontramos outro."
    )


class Notifier:
    def __init__(self, sessions: SessionFactory, outbox: Outbox, timezone: ZoneInfo, allowed_phones: frozenset[str]):
        self._sessions, self._outbox, self._timezone, self._allowed = sessions, outbox, timezone, allowed_phones

    async def prepare(self, appointment_id: UUID) -> bool:
        """Grava a mensagem do aviso pendente, sem enviar. True = havia aviso, enviado ou não."""
        async with self._sessions.begin() as session:
            appointment = await AppointmentDAO(session).get_for_update(appointment_id)
            pending = await AppointmentNoticeDAO(session).pending(appointment_id)
            if not pending:
                return False
            if appointment.sync_status != "synced":
                return True  # mudou de novo: o aviso sai depois da próxima sincronização
            last = pending[-1]
            for notice in pending:
                notice.status = "superseded"
            if appointment.status != "scheduled" or last.starts_at != appointment.starts_at:
                return False  # o próprio cliente mudou ou cancelou pelo agente nesse meio-tempo
            contact = await ContactDAO(session).get(appointment.contact_id)
            if "*" not in self._allowed and contact.phone not in self._allowed:
                last.status = "skipped"
                log.warning("aviso não enviado: número fora da lista", contact_phone_masked=mask_phone(contact.phone))
                return True
            service = await ServiceDAO(session).get(appointment.service_id)
            # O horário que o cliente conhece é o de antes da primeira mudança não avisada
            text = notice_text(contact, service, appointment, pending[0].previous_starts_at, last.reason, self._timezone)
            message = outbound(contact, text)
            message.unread_by_agent = True  # o agente precisa saber, para entender a resposta do cliente
            session.add(message)
            await session.flush()
            last.status, last.message_id = "sent", message.id
            return True
