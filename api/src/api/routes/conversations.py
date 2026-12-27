from fastapi import APIRouter, Body, Depends, Request

from src.api.deps import body_schema, page_meta, read_id, read_integer, read_search, require_user
from src.db.models import Message, User
from src.errors import ValidationFailed
from src.services.conversations import FILTERS, Conversation

NOT_FOUND = "Conversa não encontrada"
router = APIRouter(prefix="/api/v1/conversations", tags=["conversations"], dependencies=[Depends(require_user)])
UPDATE = Body(
    ...,
    json_schema_extra=body_schema(["agent_active"], {"agent_active": {"type": "boolean"}}),
    openapi_examples={
        "parar": {"summary": "Parar o agente", "value": {"agent_active": False}},
        "voltar": {"summary": "Voltar o agente", "value": {"agent_active": True}},
    },
)


def _message(message: Message) -> dict:
    author = "customer" if message.direction == "inbound" else "team" if message.by_team else "agent"
    return {
        "id": str(message.id),
        "author": author,
        "type": message.type,
        "text": message.content or message.transcription,
        "status": message.status,
        "sent_at": message.sent_at.isoformat(),
    }


def _view(item: Conversation) -> dict:
    contact, paused_at = item.contact, item.contact.agent_paused_at
    return {
        "id": str(contact.id),
        "name": contact.name,
        "phone": contact.phone,
        "agent": {
            "active": paused_at is None,
            "paused_at": paused_at.isoformat() if paused_at else None,
            "paused_by": item.paused_by,
        },
    }


def _detail(item: Conversation) -> dict:
    return _view(item) | {
        "created_at": item.contact.created_at.isoformat(),
        "appointments": [
            {
                "id": str(appointment.id), "service": service.name, "starts_at": appointment.starts_at.isoformat(),
                "ends_at": appointment.ends_at.isoformat(), "attendee_name": appointment.attendee_name,
                "sync_status": appointment.sync_status,
            }
            for appointment, service in item.appointments
        ],
    }


@router.get("", summary="Listar conversas, da mais recente para a mais antiga")
async def list_conversations(
    request: Request, page: str = "1", per_page: str = "20", q: str = "", filter: str | None = None
):
    number, size = read_integer("page", page, 1_000_000), read_integer("per_page", per_page, 100)
    if filter is not None and filter not in FILTERS:
        raise ValidationFailed.field("filter", "Use: " + ", ".join(FILTERS), "invalid_value")
    rows, total = await request.app.state.conversations.list_page(number, size, read_search(q), filter)
    return {
        "data": [_view(row) | {"last_message": _message(row.last_message)} for row in rows],
        "meta": page_meta(total, number, size),
    }


@router.get("/{conversation_id}", summary="Contato, próximos agendamentos e situação do agente")
async def get_conversation(request: Request, conversation_id: str):
    return {"data": _detail(await request.app.state.conversations.get(read_id(conversation_id, NOT_FOUND)))}


@router.get("/{conversation_id}/messages", summary="Mensagens, da mais nova para a mais antiga")
async def list_messages(request: Request, conversation_id: str, page: str = "1", per_page: str = "50"):
    number, size = read_integer("page", page, 1_000_000), read_integer("per_page", per_page, 100)
    rows, total = await request.app.state.conversations.messages(read_id(conversation_id, NOT_FOUND), number, size)
    return {"data": [_message(row) for row in rows], "meta": page_meta(total, number, size)}


@router.patch("/{conversation_id}", summary="Parar ou voltar o agente nesta conversa")
async def update_conversation(
    request: Request, conversation_id: str, body: dict = UPDATE, user: User = Depends(require_user)
):
    item = await request.app.state.conversations.set_agent(read_id(conversation_id, NOT_FOUND), body, user)
    return {"data": _detail(item)}
