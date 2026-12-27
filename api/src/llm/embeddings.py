"""Embeddings no TEI local. O e5 exige os prefixos 'passage: ' e 'query: '."""

import httpx

from src.db.models import EMBEDDING_DIM

BATCH_SIZE = 8


class EmbeddingError(RuntimeError):
    pass


class EmbeddingsClient:
    def __init__(self, http: httpx.AsyncClient, base_url: str, model: str):
        self._http, self._base_url, self._model = http, base_url, model

    async def _embed(self, texts: list[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for start in range(0, len(texts), BATCH_SIZE):
            batch = texts[start : start + BATCH_SIZE]
            try:
                response = await self._http.post(
                    f"{self._base_url}/v1/embeddings", json={"model": self._model, "input": batch}, timeout=60
                )
            except httpx.HTTPError as error:
                raise EmbeddingError(f"Servidor de embeddings inacessível ({type(error).__name__})") from error
            if response.status_code != 200:
                raise EmbeddingError(f"Servidor de embeddings respondeu {response.status_code}")
            data = sorted(response.json()["data"], key=lambda item: item["index"])
            vectors += [item["embedding"] for item in data]
        if len(vectors) != len(texts) or any(len(v) != EMBEDDING_DIM for v in vectors):
            raise EmbeddingError(f"Resposta inesperada: esperado {len(texts)} vetores de {EMBEDDING_DIM}")
        return vectors

    async def passages(self, texts: list[str]) -> list[list[float]]:
        return await self._embed([f"passage: {t}" for t in texts])

    async def query(self, text: str) -> list[float]:
        return (await self._embed([f"query: {text[:1200]}"]))[0]

    async def ping(self) -> None:
        (await self._http.get(f"{self._base_url}/health", timeout=3)).raise_for_status()
