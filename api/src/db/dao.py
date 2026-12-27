"""Acesso a dados: uma classe por tabela. Quem abre a sessão decide o commit."""

from collections.abc import Sequence
from datetime import datetime, timedelta
from uuid import UUID

from sqlalchemy import and_, case, delete, func, or_, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from src.db.models import (
    AgentRun, Appointment, AppointmentNotice, AuthSession, BusinessHours, Contact, Holiday, KnowledgeChunk, KnowledgeDocument, Message,
    Service, User,
)

MAX_SYNC_ATTEMPTS = 8


class DAO:
    def __init__(self, session: AsyncSession):
        self.session = session


def _matches(search: str):
    """Contato por nome ou telefone."""
    digits = "".join(c for c in search if c.isdigit())
    by_name = Contact.name.icontains(search, autoescape=True)
    return or_(by_name, Contact.phone.contains(digits)) if digits else by_name


class ContactDAO(DAO):
    async def get(self, contact_id: UUID) -> Contact | None:
        return await self.session.get(Contact, contact_id)

    async def get_for_update(self, contact_id: UUID) -> Contact | None:
        return await self.session.get(Contact, contact_id, with_for_update=True, populate_existing=True)

    async def find_paused(self, wa_jid: str) -> Contact | None:
        stmt = select(Contact).where(Contact.wa_jid == wa_jid, Contact.agent_paused_at.is_not(None))
        return (await self.session.scalars(stmt)).one_or_none()

    async def conversations(self, page: int, per_page: int, search: str, only: str | None):
        """Contatos com a última mensagem e o nome de quem parou o agente. only: paused ou blocked."""
        where = [select(Message.id).where(Message.contact_id == Contact.id).correlate(Contact).exists()]
        if search:
            where.append(_matches(search))
        if only == "paused":
            where.append(Contact.agent_paused_at.is_not(None))
        elif only == "blocked":
            blocked = AgentRun.guardrail.regexp_match("offense|threat|injection")
            where.append(select(AgentRun.id).where(AgentRun.contact_id == Contact.id, blocked).correlate(Contact).exists())
        total = await self.session.scalar(select(func.count()).select_from(Contact).where(*where))
        latest = (
            select(Message.id).where(Message.contact_id == Contact.id)
            .order_by(Message.sent_at.desc(), Message.created_at.desc()).limit(1).correlate(Contact).scalar_subquery()
        )
        stmt = (
            select(Contact, Message, User.name)
            .join(Message, Message.id == latest)
            .outerjoin(User, User.id == Contact.agent_paused_by)
            .where(*where)
            .order_by(Message.sent_at.desc(), Contact.id)
            .limit(per_page).offset((page - 1) * per_page)
        )
        return (await self.session.execute(stmt)).all(), total or 0

    async def customers(self, now: datetime, page: int, per_page: int, search: str = "", contact_id: UUID | None = None):
        """Clientes com o último contato deles e o próximo horário marcado."""
        where = [_matches(search)] if search else []
        if contact_id:
            where.append(Contact.id == contact_id)
        total = await self.session.scalar(select(func.count()).select_from(Contact).where(*where))
        last = (
            select(func.max(Message.sent_at)).where(Message.contact_id == Contact.id, Message.direction == "inbound")
            .correlate(Contact).scalar_subquery()
        )
        upcoming = (
            select(func.min(Appointment.starts_at))
            .where(Appointment.contact_id == Contact.id, Appointment.status == "scheduled", Appointment.starts_at > now)
            .correlate(Contact).scalar_subquery()
        )
        stmt = (
            select(Contact, last, upcoming).where(*where)
            .order_by(last.desc().nulls_last(), Contact.id)
            .limit(per_page).offset((page - 1) * per_page)
        )
        return (await self.session.execute(stmt)).all(), total or 0

    async def upsert(self, wa_jid: str, phone: str, name: str | None) -> Contact:
        stmt = insert(Contact).values(wa_jid=wa_jid, phone=phone, name=name)
        stmt = stmt.on_conflict_do_update(
            index_elements=[Contact.wa_jid],
            set_={
                "name": case((Contact.name_edited, Contact.name), else_=func.coalesce(stmt.excluded.name, Contact.name)),
                "updated_at": func.now(),
            },
        ).returning(Contact)
        return (await self.session.scalars(stmt, execution_options={"populate_existing": True})).one()

    async def lock(self, contact_id: UUID) -> None:
        """Serializa os turnos do contato até o fim da transação."""
        await self.session.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"), {"key": str(contact_id)}
        )


class MessageDAO(DAO):
    async def insert_inbound(self, **values) -> Message:
        """Idempotente por wa_message_id: a reentrega devolve a linha que já existe."""
        await self.session.execute(
            insert(Message)
            .values(direction="inbound", **values)
            .on_conflict_do_nothing(index_elements=[Message.wa_message_id])
        )
        stmt = select(Message).where(Message.wa_message_id == values["wa_message_id"])
        return (await self.session.scalars(stmt)).one()

    async def insert_team(self, **values) -> None:
        """Resposta da equipe pelo celular. Idempotente, como a de entrada."""
        await self.session.execute(
            insert(Message)
            .values(direction="outbound", status="sent", by_team=True, unread_by_agent=True, **values)
            .on_conflict_do_nothing(index_elements=[Message.wa_message_id])
        )

    async def unread(self, contact_id: UUID, limit: int) -> Sequence[Message]:
        """As últimas mensagens trocadas com o agente parado, em ordem."""
        stmt = (
            select(Message)
            .where(Message.contact_id == contact_id, Message.unread_by_agent)
            .order_by(Message.sent_at.desc(), Message.created_at.desc())
            .limit(limit)
        )
        return (await self.session.scalars(stmt)).all()[::-1]

    async def mark_read_by_agent(self, contact_id: UUID) -> None:
        await self.session.execute(
            update(Message).where(Message.contact_id == contact_id, Message.unread_by_agent).values(unread_by_agent=False)
        )

    async def page(self, contact_id: UUID, page: int, per_page: int) -> tuple[Sequence[Message], int]:
        where = Message.contact_id == contact_id
        total = await self.session.scalar(select(func.count()).select_from(Message).where(where))
        stmt = (
            select(Message).where(where)
            .order_by(Message.sent_at.desc(), Message.created_at.desc(), Message.id)
            .limit(per_page).offset((page - 1) * per_page)
        )
        return (await self.session.scalars(stmt)).all(), total or 0

    async def pending_inbound(self, contact_id: UUID) -> Sequence[Message]:
        stmt = (
            select(Message)
            .where(Message.contact_id == contact_id, Message.direction == "inbound", Message.status == "received")
            .order_by(Message.sent_at, Message.created_at)
        )
        return (await self.session.scalars(stmt)).all()

    async def unsent_outbound(self, contact_id: UUID) -> Sequence[Message]:
        stmt = (
            select(Message)
            .where(Message.contact_id == contact_id, Message.direction == "outbound", Message.status == "processing")
            .order_by(Message.created_at)
        )
        return (await self.session.scalars(stmt)).all()

    async def last_reply(self, contact_id: UUID) -> str:
        stmt = (
            select(Message.content)
            .where(Message.contact_id == contact_id, Message.direction == "outbound")
            .order_by(Message.created_at.desc())
            .limit(1)
        )
        return await self.session.scalar(stmt) or ""

    async def set_status(self, ids: Sequence[UUID], status: str, **values) -> None:
        await self.session.execute(
            update(Message).where(Message.id.in_(ids)).values(status=status, **values)
        )


class ServiceDAO(DAO):
    async def get(self, service_id: UUID, for_update: bool = False) -> Service | None:
        return await self.session.get(Service, service_id, with_for_update=for_update or None)

    async def list_all(self, active: bool | None = None) -> Sequence[Service]:
        where = [] if active is None else [Service.active == active]
        return (await self.session.scalars(select(Service).where(*where).order_by(Service.name))).all()

    async def list_active(self) -> Sequence[Service]:
        return await self.list_all(active=True)

    async def find_by_name(self, name: str) -> Service | None:
        stmt = select(Service).where(func.lower(Service.name) == name.strip().lower())
        return (await self.session.scalars(stmt.order_by(Service.created_at))).first()


class BusinessHoursDAO(DAO):
    async def list_all(self) -> Sequence[BusinessHours]:
        stmt = select(BusinessHours).order_by(BusinessHours.weekday, BusinessHours.opens_at)
        return (await self.session.scalars(stmt)).all()

    async def replace_day(self, weekday: int, rows: Sequence[BusinessHours]) -> None:
        # Duas trocas simultâneas do mesmo dia somariam as faixas
        await self.session.execute(text("LOCK TABLE business_hours IN SHARE ROW EXCLUSIVE MODE"))
        await self.session.execute(delete(BusinessHours).where(BusinessHours.weekday == weekday))
        self.session.add_all(rows)


class HolidayDAO(DAO):
    async def get(self, holiday_id: UUID) -> Holiday | None:
        return await self.session.get(Holiday, holiday_id)

    async def list_all(self) -> Sequence[Holiday]:
        return (await self.session.scalars(select(Holiday).order_by(Holiday.date))).all()


class AppointmentDAO(DAO):
    async def get_for_update(self, appointment_id: UUID) -> Appointment | None:
        return await self.session.get(Appointment, appointment_id, with_for_update=True, populate_existing=True)

    async def scheduled_between(self, start: datetime, end: datetime) -> Sequence[Appointment]:
        stmt = select(Appointment).where(
            Appointment.status == "scheduled", Appointment.starts_at < end, Appointment.ends_at > start
        )
        return (await self.session.scalars(stmt)).all()

    async def upcoming(self, contact_id: UUID, now: datetime) -> Sequence[tuple[Appointment, Service]]:
        stmt = (
            select(Appointment, Service)
            .join(Service, Service.id == Appointment.service_id)
            .where(Appointment.contact_id == contact_id, Appointment.status == "scheduled", Appointment.ends_at > now)
            .order_by(Appointment.starts_at)
        )
        return [tuple(row) for row in (await self.session.execute(stmt)).all()]

    async def detailed(
        self, start: datetime | None = None, end: datetime | None = None, appointment_id: UUID | None = None
    ) -> Sequence[tuple[Appointment, Contact, Service]]:
        """Com cliente e serviço: um agendamento, ou os do período que não foram cancelados."""
        where = [Appointment.id == appointment_id] if appointment_id else [
            Appointment.status != "cancelled", Appointment.starts_at < end, Appointment.ends_at > start
        ]
        stmt = (
            select(Appointment, Contact, Service)
            .join(Contact, Contact.id == Appointment.contact_id).join(Service, Service.id == Appointment.service_id)
            .where(*where).order_by(Appointment.starts_at)
        )
        return [tuple(row) for row in (await self.session.execute(stmt)).all()]

    async def of_contact(self, contact_id: UUID, limit: int) -> Sequence[tuple[Appointment, Service]]:
        """Do mais novo para o mais antigo, inclusive cancelados."""
        stmt = (
            select(Appointment, Service).join(Service, Service.id == Appointment.service_id)
            .where(Appointment.contact_id == contact_id).order_by(Appointment.starts_at.desc()).limit(limit)
        )
        return [tuple(row) for row in (await self.session.execute(stmt)).all()]

    async def stale_unsynced(self, older_than: timedelta, never_tried: timedelta) -> Sequence[UUID]:
        """never_tried: gravados pela API sem conseguir entrar na fila."""
        waiting = func.now() - Appointment.updated_at
        stmt = select(Appointment.id).where(
            Appointment.sync_status != "synced",
            Appointment.sync_attempts < MAX_SYNC_ATTEMPTS,
            or_(waiting > older_than, and_(Appointment.sync_attempts == 0, waiting > never_tried)),
        )
        return (await self.session.scalars(stmt)).all()


class AppointmentNoticeDAO(DAO):
    async def of(self, appointment_ids: Sequence[UUID]):
        """(aviso, mensagem, quem fez), do mais antigo para o mais novo."""
        stmt = (
            select(AppointmentNotice, Message, User.name)
            .outerjoin(Message, Message.id == AppointmentNotice.message_id)
            .outerjoin(User, User.id == AppointmentNotice.created_by)
            .where(AppointmentNotice.appointment_id.in_(appointment_ids))
            .order_by(AppointmentNotice.created_at)
        )
        return (await self.session.execute(stmt)).all() if appointment_ids else []

    async def pending(self, appointment_id: UUID) -> Sequence[AppointmentNotice]:
        stmt = (
            select(AppointmentNotice)
            .where(AppointmentNotice.appointment_id == appointment_id, AppointmentNotice.status == "pending")
            .order_by(AppointmentNotice.created_at)
        )
        return (await self.session.scalars(stmt)).all()

    async def stale(self, older_than: timedelta) -> Sequence[UUID]:
        """Agendamentos já no Google cujo aviso não saiu."""
        stmt = (
            select(AppointmentNotice.appointment_id).distinct()
            .join(Appointment, Appointment.id == AppointmentNotice.appointment_id)
            .where(
                AppointmentNotice.status == "pending", Appointment.sync_status == "synced",
                AppointmentNotice.created_at < func.now() - older_than,
            )
        )
        return (await self.session.scalars(stmt)).all()


class DocumentDAO(DAO):
    async def get(self, document_id: UUID, for_update: bool = False) -> KnowledgeDocument | None:
        return await self.session.get(
            KnowledgeDocument, document_id, with_for_update=for_update or None, populate_existing=True
        )

    async def find_by_filename(self, filename: str) -> KnowledgeDocument | None:
        stmt = select(KnowledgeDocument).where(KnowledgeDocument.filename == filename)
        return (await self.session.scalars(stmt)).one_or_none()

    async def upsert_pending(self, **values) -> KnowledgeDocument:
        stmt = insert(KnowledgeDocument).values(status="pending", **values)
        stmt = stmt.on_conflict_do_update(
            index_elements=[KnowledgeDocument.filename],
            set_={
                "storage_path": stmt.excluded.storage_path,
                "content_hash": stmt.excluded.content_hash,
                "size_bytes": stmt.excluded.size_bytes,
                "status": "pending",
                "error": None,
                "updated_at": func.now(),
            },
        ).returning(KnowledgeDocument)
        return (await self.session.scalars(stmt, execution_options={"populate_existing": True})).one()

    async def list_page(self, page: int, per_page: int, status: str | None, newest_first: bool):
        where = [KnowledgeDocument.status == status] if status else []
        total = await self.session.scalar(select(func.count()).select_from(KnowledgeDocument).where(*where))
        order = KnowledgeDocument.created_at
        stmt = (
            select(KnowledgeDocument)
            .where(*where)
            .order_by(order.desc() if newest_first else order, KnowledgeDocument.id)
            .limit(per_page)
            .offset((page - 1) * per_page)
        )
        return (await self.session.scalars(stmt)).all(), total or 0

    async def stale_unprocessed(self, older_than: timedelta) -> Sequence[UUID]:
        stmt = select(KnowledgeDocument.id).where(
            or_(KnowledgeDocument.status == "pending", KnowledgeDocument.status == "processing"),
            KnowledgeDocument.updated_at < func.now() - older_than,
        )
        return (await self.session.scalars(stmt)).all()


class ChunkDAO(DAO):
    async def count(self, document_id: UUID) -> int:
        stmt = select(func.count()).select_from(KnowledgeChunk).where(KnowledgeChunk.document_id == document_id)
        return await self.session.scalar(stmt) or 0

    async def replace(self, document_id: UUID, chunks: Sequence[KnowledgeChunk]) -> None:
        await self.session.execute(delete(KnowledgeChunk).where(KnowledgeChunk.document_id == document_id))
        self.session.add_all(chunks)


class AgentRunDAO(DAO):
    def add(self, **values) -> None:
        self.session.add(AgentRun(**values))


class UserDAO(DAO):
    async def get(self, user_id: UUID) -> User | None:
        return await self.session.get(User, user_id)

    async def get_for_update(self, user_id: UUID) -> User | None:
        return await self.session.get(User, user_id, with_for_update=True, populate_existing=True)

    async def get_for_share(self, user_id: UUID) -> User | None:
        return await self.session.get(User, user_id, with_for_update={"read": True})

    async def find_by_email(self, email: str) -> User | None:
        return (await self.session.scalars(select(User).where(func.lower(User.email) == email.lower()))).one_or_none()

    async def list_all(self) -> Sequence[User]:
        return (await self.session.scalars(select(User).order_by(User.name, User.id))).all()

    async def lock_active_admins(self) -> Sequence[User]:
        stmt = select(User).where(User.role == "admin", User.active).order_by(User.id).with_for_update()
        return (await self.session.scalars(stmt)).all()


class AuthSessionDAO(DAO):
    async def with_user(self, session_id: UUID, for_update: bool = False) -> tuple[AuthSession, User] | None:
        stmt = select(AuthSession, User).join(User, User.id == AuthSession.user_id).where(AuthSession.id == session_id)
        if for_update:
            stmt = stmt.with_for_update(of=AuthSession)
        row = (await self.session.execute(stmt)).one_or_none()
        return tuple(row) if row else None

    async def delete_expired(self, user_id: UUID, now: datetime) -> None:
        await self.session.execute(
            delete(AuthSession).where(AuthSession.user_id == user_id, AuthSession.expires_at <= now)
        )

    async def revoke(self, session_id: UUID, now: datetime) -> None:
        await self._revoke(AuthSession.id == session_id, now)

    async def revoke_user(self, user_id: UUID, now: datetime) -> None:
        await self._revoke(AuthSession.user_id == user_id, now)

    async def _revoke(self, condition, now: datetime) -> None:
        await self.session.execute(
            update(AuthSession).where(condition, AuthSession.revoked_at.is_(None)).values(revoked_at=now)
        )
