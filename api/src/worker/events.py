"""Interpreta o evento Message do Evolution Go."""

import re
from dataclasses import dataclass
from datetime import UTC, datetime

_JID = re.compile(r"^(\d+)(?::\d+)?@(s\.whatsapp\.net|lid)$")
_MEDIA = {"image": "image", "document": "document", "audio": "audio", "ptt": "audio", "video": "other"}
_MEDIA_KEYS = {
    "audioMessage": "audio", "imageMessage": "image", "documentMessage": "document", "videoMessage": "other",
}


@dataclass(frozen=True)
class IncomingMessage:
    wa_message_id: str
    jid: str
    phone: str
    name: str | None
    type: str
    text: str | None
    sent_at: datetime
    mimetype: str | None = None
    audio_base64: str | None = None


def _normalize_jid(raw) -> str | None:
    match = _JID.match(str(raw or ""))
    return f"{match[1]}@{match[2]}" if match else None


def _timestamp(raw) -> datetime:
    try:
        value = datetime.fromisoformat(str(raw))
    except ValueError:
        return datetime.now(UTC)
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def ignored_shape(payload: dict) -> dict:
    """Descreve um evento ignorado para o log: só estrutura, sem conteúdo nem telefone."""
    data = payload.get("data")
    data = data if isinstance(data, dict) else {}
    info, body = data.get("Info") or {}, data.get("Message") or {}
    return {
        "own": bool(info.get("IsFromMe")), "group": bool(info.get("IsGroup")), "edit": bool(data.get("IsEdit")),
        "server": str(info.get("Chat") or "").rpartition("@")[2], "has_id": bool(info.get("ID")),
        "fields": sorted(body) if isinstance(body, dict) else [], "data_keys": [] if info else sorted(data),
    }


def parse_message(payload: dict, own: bool = False) -> IncomingMessage | None:
    """None para o que deve ser ignorado: grupos, status, canais, reações, edições e mensagens próprias.

    own=True lê só as próprias: o que a equipe escreveu pelo celular. jid é sempre o do cliente.
    """
    data = payload.get("data")
    if not isinstance(data, dict):
        return None
    info, body = data.get("Info") or {}, data.get("Message") or {}
    if bool(info.get("IsFromMe")) != own or info.get("IsGroup") or data.get("IsEdit") or not info.get("ID"):
        return None
    jid = _normalize_jid(info.get("Chat"))
    if jid is None:
        return None
    if jid.endswith("@lid"):  # prefere o número real, quando o WhatsApp o informa
        alternative = _normalize_jid(info.get("RecipientAlt" if own else "SenderAlt"))
        if alternative and alternative.endswith("@s.whatsapp.net"):
            jid = alternative

    media_key = next((key for key in _MEDIA_KEYS if isinstance(body.get(key), dict)), None)
    media = body[media_key] if media_key else {}
    text = body.get("conversation") or (body.get("extendedTextMessage") or {}).get("text") or media.get("caption")
    kind = _MEDIA_KEYS[media_key] if media_key else _MEDIA.get(info.get("MediaType") or "")
    if kind is None:
        if not text:
            return None
        kind = "text"
    return IncomingMessage(
        wa_message_id=str(info["ID"]), jid=jid, phone=jid.split("@")[0], name=None if own else info.get("PushName") or None,
        type=kind, text=text, sent_at=_timestamp(info.get("Timestamp")), mimetype=media.get("mimetype"),
        audio_base64=body.get("base64") if kind == "audio" else None,
    )
