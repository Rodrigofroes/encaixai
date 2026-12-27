from uuid import UUID, uuid4

import httpx
import pytest

from src.api.main import create_app
from src.db.dao import ChunkDAO, DocumentDAO
from src.ingest.markdown import MAX_CHARS, split_markdown
from src.ingest.service import ingest_document
from src.llm.embeddings import EmbeddingError
from tests.fakes import sign_in

URL = "/api/v1/documents"
MARKDOWN = "# Serviços\n\nAtendemos em casa.\n\n## Preço\n\nA consulta custa R$ 150.\n"


@pytest.fixture
async def client(settings, rabbit, sessions):
    app = create_app(settings, rabbit)
    transport = httpx.ASGITransport(app)
    async with app.router.lifespan_context(app), httpx.AsyncClient(
        transport=transport, base_url="https://t"
    ) as client:
        await sign_in(client)
        yield client


def upload(client, name="servicos.md", content=MARKDOWN.encode()):
    return client.post(URL, files={"file": (name, content, "text/markdown")})


async def test_upload_list_and_delete(client, rabbit, sessions, embeddings, tmp_path):
    response = await upload(client)
    data = response.json()["data"]
    assert response.status_code == 202 and data["status"] == "pending"
    assert response.headers["Location"] == f"{URL}/{data['id']}"
    assert rabbit.published == [("knowledge.ingest", {"document_id": data["id"]})]
    assert (tmp_path / "knowledge/servicos.md").read_text() == MARKDOWN

    await ingest_document(sessions, embeddings, UUID(data["id"]))
    detail = (await client.get(f"{URL}/{data['id']}")).json()["data"]
    assert (detail["status"], detail["chunks"]) == ("ready", 2)

    # Mesmo conteúdo não reprocessa; conteúdo novo substitui os trechos
    assert (await upload(client)).json()["data"]["status"] == "ready"
    assert len(rabbit.published) == 1
    replaced = (await upload(client, content=b"# Novo\n\nTexto")).json()["data"]
    assert (replaced["id"], replaced["status"]) == (data["id"], "pending")
    await ingest_document(sessions, embeddings, UUID(data["id"]))
    assert (await client.get(f"{URL}/{data['id']}")).json()["data"]["chunks"] == 1

    listing = (await client.get(URL, params={"status": "ready", "per_page": "1"})).json()
    assert listing["meta"] == {"total": 1, "page": 1, "per_page": 1, "total_pages": 1}

    assert (await client.delete(f"{URL}/{data['id']}")).status_code == 204
    assert not list((tmp_path / "knowledge").iterdir())
    async with sessions() as session:
        assert await ChunkDAO(session).count(UUID(data["id"])) == 0
    assert (await client.delete(f"{URL}/{data['id']}")).status_code == 404


@pytest.mark.parametrize("name,content,status", [
    ("nota.txt", b"x", 422), ("../fora.md", b"x", 422), ("a..b.md", b"x", 422), ("com espaço.md", b"x", 422),
    (".md", b"x", 422), ("a.md", b"\xff\xfe", 422), ("a.md", b"  ", 422), ("a.md", b"x" * 524289, 413),
])
async def test_upload_validation(client, rabbit, name, content, status):
    response = await upload(client, name, content)
    assert response.status_code == status and "code" in response.json()["error"]
    assert rabbit.published == []


async def test_bad_requests(client):
    assert (await client.post(URL)).status_code == 422
    assert (await client.get(f"{URL}/nao-uuid")).status_code == 404
    assert (await client.get(f"{URL}/{uuid4()}")).status_code == 404
    for params in ({"page": "0"}, {"page": "²"}, {"per_page": "101"}, {"status": "x"}, {"sort": "nome"}):
        assert (await client.get(URL, params=params)).status_code == 422, params


async def test_queue_down_keeps_document_pending(client, rabbit):
    rabbit.fail = True
    response = await upload(client)
    assert response.status_code == 202 and response.json()["data"]["status"] == "pending"


async def test_embedding_failure_marks_failed(client, sessions):
    class Broken:
        async def passages(self, texts):
            raise EmbeddingError("fora do ar")

    document_id = UUID((await upload(client)).json()["data"]["id"])
    with pytest.raises(EmbeddingError):
        await ingest_document(sessions, Broken(), document_id)
    async with sessions() as session:
        document = await DocumentDAO(session).get(document_id)
        assert document.status == "failed" and "fora do ar" in document.error


def test_split_respects_headings_fences_and_limit():
    sections = split_markdown("intro\n\n# A\n\n```\n# comentário\n```\n\n## B\n\n" + "palavra " * 400 + "\n\n# C\n\n" + "x" * 3000)
    assert [s.heading for s in sections][:3] == [None, "A", "A > B"]
    assert "# comentário" in sections[1].content
    assert all(len(s.heading or "") + len(s.content) <= MAX_CHARS for s in sections)
    assert sum(s.content.count("palavra") for s in sections) == 400
    assert sum(len(s.content) for s in sections if s.heading == "C") == 3000
