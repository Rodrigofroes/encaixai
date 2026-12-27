from src.db.dao import ChunkDAO, DocumentDAO
from src.db.hybrid_search import hybrid_search
from src.db.models import KnowledgeChunk

TEXTS = [
    "O estacionamento fica nos fundos e é gratuito para clientes.",
    "Aceitamos Pix, cartão de crédito em até 3x e dinheiro.",
    "Cancelamentos devem ser feitos com 24 horas de antecedência.",
    "O protocolo XZ-900 é usado na limpeza dos equipamentos.",
    "Crianças precisam estar acompanhadas de um responsável.",
    "O endereço é Rua das Flores, 100, próximo ao metrô.",
]


async def test_exact_term_paraphrase_and_limit(sessions, embeddings):
    async with sessions.begin() as session:
        document = await DocumentDAO(session).upsert_pending(filename="a.md", storage_path="a", content_hash="h", size_bytes=1)
        vectors = await embeddings.passages(TEXTS)
        await ChunkDAO(session).replace(
            document.id,
            [KnowledgeChunk(document_id=document.id, position=i, content=t, embedding=v) for i, (t, v) in enumerate(zip(TEXTS, vectors))],
        )

    async def search(query, limit=3):
        async with sessions() as session:
            return [hit.content for hit in await hybrid_search(session, query, await embeddings.query(query), limit)]

    assert (await search("o que é XZ-900?"))[0] == TEXTS[3]
    assert TEXTS[1] in (await search("quais as formas de pagamento?"))[:2]
    assert TEXTS[0] in (await search("tem onde deixar o carro?"))[:2]
    assert len(await search("cliente", limit=2)) == 2
    assert len(await search("& | ! ' :* de")) == 3  # operadores e stopwords não quebram a consulta
