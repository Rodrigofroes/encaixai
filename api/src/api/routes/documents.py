from uuid import UUID

from fastapi import APIRouter, Depends, File, Request, Response, UploadFile

from src.api.deps import read_integer, require_user
from src.db.models import KnowledgeDocument
from src.errors import NotFound, PayloadTooLarge, ValidationFailed

PREFIX = "/api/v1/documents"
STATUSES = ("pending", "processing", "ready", "failed")
router = APIRouter(prefix=PREFIX, tags=["documents"], dependencies=[Depends(require_user)])


def _view(document: KnowledgeDocument, **extra) -> dict:
    return {
        "id": str(document.id),
        "filename": document.filename,
        "size_bytes": document.size_bytes,
        "status": document.status,
        "error": document.error,
        "created_at": document.created_at.isoformat(),
        "updated_at": document.updated_at.isoformat(),
        **extra,
    }


def _document_id(raw: str) -> UUID:
    try:
        return UUID(raw)
    except ValueError:
        raise NotFound("Documento não encontrado") from None


@router.post("", status_code=202)
async def upload_document(request: Request, response: Response, file: UploadFile = File(...)):
    limit = request.app.state.settings.knowledge_max_bytes
    content = await file.read(limit + 1)
    if len(content) > limit:
        raise PayloadTooLarge(f"O arquivo passa do limite de {limit} bytes")
    document = await request.app.state.documents.upload(file.filename, content)
    response.headers["Location"] = f"{PREFIX}/{document.id}"
    return {"data": _view(document)}


@router.get("")
async def list_documents(
    request: Request, page: str = "1", per_page: str = "20", status: str | None = None, sort: str = "-created_at"
):
    page_number, size = read_integer("page", page, 1_000_000), read_integer("per_page", per_page, 100)
    if status is not None and status not in STATUSES:
        raise ValidationFailed.field("status", "Use: " + ", ".join(STATUSES), "invalid_value")
    if sort not in ("created_at", "-created_at"):
        raise ValidationFailed.field("sort", "Use created_at ou -created_at", "invalid_value")
    rows, total = await request.app.state.documents.list_page(page_number, size, status, sort.startswith("-"))
    return {
        "data": [_view(row) for row in rows],
        "meta": {"total": total, "page": page_number, "per_page": size, "total_pages": -(-total // size)},
    }


@router.get("/{document_id}")
async def get_document(request: Request, document_id: str):
    document, chunks = await request.app.state.documents.get(_document_id(document_id))
    return {"data": _view(document, chunks=chunks)}


@router.delete("/{document_id}", status_code=204)
async def delete_document(request: Request, document_id: str):
    await request.app.state.documents.delete(_document_id(document_id))
