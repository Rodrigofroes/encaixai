"""Ingestão de um documento: arquivo em storage/ -> trechos com embeddings no banco."""

import hashlib
from pathlib import Path
from uuid import UUID

from src.db.dao import ChunkDAO, DocumentDAO
from src.db.models import KnowledgeChunk
from src.db.session import SessionFactory
from src.ingest.markdown import split_markdown
from src.llm.embeddings import EmbeddingsClient
from src.logs import get_logger

log = get_logger("ingest")


async def ingest_document(sessions: SessionFactory, embeddings: EmbeddingsClient, document_id: UUID) -> None:
    async with sessions.begin() as session:
        document = await DocumentDAO(session).get(document_id, for_update=True)
        if document is None or document.status == "ready":
            return
        document.status = "processing"
        path, content_hash = Path(document.storage_path), document.content_hash
    try:
        raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != content_hash:
            raise RuntimeError("O arquivo em storage não corresponde ao registro")
        sections = split_markdown(raw.decode("utf-8"))
        vectors = await embeddings.passages([s.text for s in sections])
    except Exception as error:
        await _finish(sessions, document_id, content_hash, "failed", error=f"{type(error).__name__}: {error}"[:500])
        raise
    chunks = [
        KnowledgeChunk(document_id=document_id, position=i, heading=s.heading, content=s.content, embedding=v)
        for i, (s, v) in enumerate(zip(sections, vectors, strict=True))
    ]
    await _finish(sessions, document_id, content_hash, "ready", chunks=chunks)
    log.info("documento ingerido", correlation_id=str(document_id), chunks=len(chunks))


async def _finish(sessions, document_id, content_hash, status, *, chunks=None, error=None) -> None:
    async with sessions.begin() as session:
        document = await DocumentDAO(session).get(document_id, for_update=True)
        # Apagado ou substituído durante o processamento: o resultado não vale mais
        if document is None or document.content_hash != content_hash:
            return
        if chunks is not None:
            await ChunkDAO(session).replace(document_id, chunks)
        document.status, document.error = status, error
