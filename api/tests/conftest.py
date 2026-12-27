"""Testes contra Postgres real, num banco próprio (secretaria_test) recriado a cada execução."""

import os
from dataclasses import replace
from pathlib import Path

import httpx
import psycopg
import pytest
from sqlalchemy import text

from src.config import load_settings
from src.db.session import create_engine, create_session_factory
from src.llm.embeddings import EmbeddingsClient

ADMIN_URL = os.environ.get("TEST_ADMIN_URL", "postgresql://postgres:postgres@localhost:5432/postgres")
TEST_DB = os.environ.get("TEST_DB", "secretaria_test")  # outro nome permite rodar partes em paralelo
TABLES = "agent_runs, appointment_notices, appointments, messages, contacts, services, business_hours, holidays, knowledge_chunks, knowledge_documents, " \
    "auth_sessions, users"


@pytest.fixture(scope="session")
def database_url() -> str:
    base = ADMIN_URL.rsplit("/", 1)[0]
    try:
        with psycopg.connect(ADMIN_URL, autocommit=True, connect_timeout=3) as conn:
            conn.execute(f"DROP DATABASE IF EXISTS {TEST_DB} WITH (FORCE)")
            conn.execute(f"CREATE DATABASE {TEST_DB}")
    except psycopg.OperationalError:
        pytest.skip("Postgres fora do ar: docker compose up -d postgres")
    with psycopg.connect(f"{base}/{TEST_DB}", autocommit=True) as conn:
        for script in sorted(Path("sql").glob("*.sql")):
            conn.execute(script.read_text())
    return f"{base}/{TEST_DB}".replace("postgresql://", "postgresql+psycopg://")


@pytest.fixture
async def sessions(database_url):
    engine = create_engine(database_url)
    async with engine.begin() as conn:
        await conn.execute(text(f"TRUNCATE {TABLES} CASCADE"))
    yield create_session_factory(engine)
    await engine.dispose()


@pytest.fixture
def settings(database_url, tmp_path):
    return replace(
        load_settings(), jwt_secret="segredo-de-teste-" * 4, cookie_secure=True,
        cors_origins=frozenset({"https://painel.t"}), database_url=database_url, storage_dir=tmp_path,
        amqp_url="", knowledge_max_bytes=524288, debounce_seconds=0,
    )


class FakeRabbit:
    def __init__(self):
        self.published: list[tuple[str, dict]] = []
        self.fail = False

    async def publish(self, queue, payload):
        if self.fail:
            raise ConnectionError("fila fora do ar")
        self.published.append((queue, payload))

    async def ping(self):
        if self.fail:
            raise ConnectionError("fila fora do ar")

    async def close(self):
        pass


@pytest.fixture
def rabbit():
    return FakeRabbit()


@pytest.fixture
async def embeddings():
    """TEI real; sem ele o teste é pulado, não simulado."""
    async with httpx.AsyncClient() as http:
        client = EmbeddingsClient(http, os.environ.get("EMBEDDINGS_BASE_URL", "http://localhost:8081"), "intfloat/multilingual-e5-small")
        try:
            await client.ping()
        except httpx.HTTPError:
            pytest.skip("TEI fora do ar: docker compose up -d embeddings")
        yield client
