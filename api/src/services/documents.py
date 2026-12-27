"""Regras dos documentos de conhecimento. Arquivos ficam em storage/knowledge/."""

import hashlib
import os
import re
from pathlib import Path
from uuid import UUID, uuid4

from src.db.dao import ChunkDAO, DocumentDAO
from src.db.models import KnowledgeDocument
from src.db.session import SessionFactory
from src.errors import NotFound, ValidationFailed
from src.logs import get_logger
from src.messaging.rabbitmq import KNOWLEDGE_INGEST

log = get_logger("documents")
_FILENAME = re.compile(r"[a-z0-9_-][a-z0-9._-]{0,120}\.md")


def validate_filename(filename: str | None) -> str:
    # Minúsculas: "A.md" e "a.md" seriam o mesmo arquivo em discos que ignoram caixa
    name = (filename or "").strip().lower()
    if not name.endswith(".md"):
        raise ValidationFailed.field("file", "Extensão deve ser .md")
    if ".." in name or not _FILENAME.fullmatch(name):
        raise ValidationFailed.field("file", "Nome aceita apenas letras sem acento, números, '-', '_' e '.'")
    return name


def validate_content(content: bytes) -> None:
    try:
        decoded = content.decode("utf-8")
    except UnicodeDecodeError:
        raise ValidationFailed.field("file", "Conteúdo deve ser UTF-8", "invalid_encoding") from None
    if not decoded.strip():
        raise ValidationFailed.field("file", "Arquivo vazio", "empty")
    if "\x00" in decoded:
        raise ValidationFailed.field("file", "Conteúdo deve ser texto", "invalid_encoding")


class DocumentService:
    def __init__(self, sessions: SessionFactory, rabbit, storage_dir: Path):
        self._sessions, self._rabbit = sessions, rabbit
        self._folder = storage_dir.resolve() / "knowledge"

    async def upload(self, filename: str | None, content: bytes) -> KnowledgeDocument:
        name = validate_filename(filename)
        validate_content(content)
        content_hash = hashlib.sha256(content).hexdigest()
        self._folder.mkdir(parents=True, exist_ok=True)
        path = self._folder / name
        temporary = self._folder / f".{uuid4().hex}.tmp"
        try:
            temporary.write_bytes(content)
            async with self._sessions.begin() as session:
                dao = DocumentDAO(session)
                current = await dao.find_by_filename(name)
                if current and current.content_hash == content_hash and current.status == "ready":
                    return current
                document = await dao.upsert_pending(
                    filename=name, storage_path=str(path), content_hash=content_hash, size_bytes=len(content)
                )
                # A linha está bloqueada até o commit, então envios simultâneos não se cruzam
                os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)
        try:
            await self._rabbit.publish(KNOWLEDGE_INGEST, {"document_id": str(document.id)})
        except Exception:
            # Continua 'pending'; o worker republica pendências periodicamente
            log.error("falha ao enfileirar ingestão", correlation_id=str(document.id), exc_info=True)
        return document

    async def list_page(self, page: int, per_page: int, status: str | None, newest_first: bool):
        async with self._sessions() as session:
            return await DocumentDAO(session).list_page(page, per_page, status, newest_first)

    async def get(self, document_id: UUID) -> tuple[KnowledgeDocument, int]:
        async with self._sessions() as session:
            document = await DocumentDAO(session).get(document_id)
            if document is None:
                raise NotFound("Documento não encontrado")
            return document, await ChunkDAO(session).count(document_id)

    async def delete(self, document_id: UUID) -> None:
        async with self._sessions.begin() as session:
            document = await DocumentDAO(session).get(document_id, for_update=True)
            if document is None:
                raise NotFound("Documento não encontrado")
            await session.delete(document)
            await session.flush()
            Path(document.storage_path).unlink(missing_ok=True)
