"""Busca híbrida: vetor (cosseno) + texto (português), combinados com Reciprocal Rank Fusion."""

from dataclasses import dataclass

from pgvector import Vector
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

RRF_K = 60
CANDIDATES = 20

# plainto_tsquery exige todos os termos; numa pergunta inteira quase nada casaria.
# Trocar & por | busca qualquer termo e deixa o ts_rank ordenar.
_SQL = text("""
WITH semantic AS (
    SELECT id, row_number() OVER (ORDER BY distance, id) AS rank
    FROM (
        SELECT id, embedding <=> CAST(:embedding AS vector) AS distance
        FROM knowledge_chunks ORDER BY distance LIMIT :candidates
    ) nearest
),
query AS (
    SELECT replace(plainto_tsquery('portuguese', :query)::text, '&', '|')::tsquery AS q
),
lexical AS (
    SELECT id, row_number() OVER (ORDER BY score DESC, id) AS rank
    FROM (
        SELECT c.id, ts_rank(c.tsv, query.q) AS score
        FROM knowledge_chunks c, query WHERE c.tsv @@ query.q
        ORDER BY score DESC LIMIT :candidates
    ) matched
)
SELECT d.filename, c.heading, c.content,
       coalesce(1.0 / (:k + s.rank), 0) + coalesce(1.0 / (:k + l.rank), 0) AS score
FROM semantic s
FULL OUTER JOIN lexical l ON l.id = s.id
JOIN knowledge_chunks c ON c.id = coalesce(s.id, l.id)
JOIN knowledge_documents d ON d.id = c.document_id
ORDER BY score DESC, c.id
LIMIT :limit
""")


@dataclass(frozen=True)
class SearchHit:
    filename: str
    heading: str | None
    content: str
    score: float


async def hybrid_search(session: AsyncSession, query: str, embedding: list[float], limit: int = 5) -> list[SearchHit]:
    rows = await session.execute(
        _SQL,
        {"query": query, "embedding": Vector(embedding).to_text(), "candidates": CANDIDATES, "k": RRF_K, "limit": limit},
    )
    return [SearchHit(r.filename, r.heading, r.content, float(r.score)) for r in rows]
