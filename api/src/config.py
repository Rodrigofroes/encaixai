"""Configuração por variáveis de ambiente, com validação própria."""

import os
import re
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


class ConfigError(RuntimeError):
    pass


def _text(name: str, default: str = "") -> str:
    return (os.environ.get(name) or default).strip()


def _number(name: str, default: float, kind=int, minimum: float = 0):
    raw = _text(name, str(default))
    try:
        value = kind(raw)
    except ValueError:
        raise ConfigError(f"{name} deve ser numérico") from None
    if value < minimum:
        raise ConfigError(f"{name} deve ser no mínimo {minimum}")
    return value


def _boolean(name: str, default: str) -> bool:
    raw = _text(name, default).lower()
    if raw not in ("true", "false"):
        raise ConfigError(f"{name} deve ser true ou false")
    return raw == "true"


def _secret(name: str, minimum: int) -> str:
    raw = _text(name)
    if raw and len(raw) < minimum:
        raise ConfigError(f"{name} deve ter ao menos {minimum} caracteres")
    return raw


def _origins(name: str) -> frozenset[str]:
    """Endereços do painel web, separados por vírgula: https://painel.empresa.com"""
    origins = [item.strip().rstrip("/") for item in _text(name).split(",") if item.strip()]
    if not all(re.fullmatch(r"https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?", origin) for origin in origins):
        raise ConfigError(f"{name} deve ter endereços como https://painel.empresa.com, separados por vírgula")
    return frozenset(origins)


def _timezone(name: str, default: str) -> ZoneInfo:
    try:
        return ZoneInfo(_text(name, default))
    except (ZoneInfoNotFoundError, ValueError):
        raise ConfigError(f"{name} não é um fuso válido") from None


def _phones(name: str) -> frozenset[str]:
    """Números com DDI separados por vírgula, ou * para todos."""
    raw = _text(name)
    if raw == "*":
        return frozenset(raw)
    if not raw:
        return frozenset()
    phones = [re.sub(r"[\s+().-]", "", item) for item in raw.split(",")]
    if not all(re.fullmatch(r"[0-9]{8,15}", phone) for phone in phones):
        raise ConfigError(f"{name} deve ter números com DDI, separados por vírgula")
    return frozenset(phones)


@dataclass(frozen=True)
class Settings:
    log_level: str
    jwt_secret: str = field(repr=False)
    access_token_minutes: int
    refresh_token_days: int
    cookie_secure: bool
    cors_origins: frozenset[str]
    database_url: str = field(repr=False)
    storage_dir: Path
    knowledge_max_bytes: int
    amqp_url: str = field(repr=False)
    evolution_base_url: str
    evolution_global_api_key: str = field(repr=False)
    llm_base_url: str
    llm_api_key: str = field(repr=False)
    llm_model: str
    guardrail_model: str
    stt_model: str
    embeddings_base_url: str
    embedding_model: str
    google_calendar_id: str
    google_service_account_file: str
    timezone: ZoneInfo
    debounce_seconds: float
    typing_min_seconds: float
    typing_max_seconds: float
    allowed_phones: frozenset[str] = field(repr=False)

    def require(self, *names: str) -> None:
        """Falha na subida, listando tudo o que falta de uma vez."""
        missing = [name.upper() for name in names if not getattr(self, name)]
        if missing:
            raise ConfigError("Variáveis obrigatórias ausentes: " + ", ".join(missing))


def load_settings() -> Settings:
    typing_min = _number("TYPING_MIN_SECONDS", 5, float)
    return Settings(
        log_level=_text("LOG_LEVEL", "INFO").upper(),
        jwt_secret=_secret("JWT_SECRET", 32),
        access_token_minutes=_number("ACCESS_TOKEN_MINUTES", 15, minimum=1),
        refresh_token_days=_number("REFRESH_TOKEN_DAYS", 7, minimum=1),
        cookie_secure=_boolean("COOKIE_SECURE", "true"),
        cors_origins=_origins("CORS_ORIGINS"),
        database_url=_text("DATABASE_URL"),
        storage_dir=Path(_text("STORAGE_DIR", "./storage")),
        knowledge_max_bytes=_number("KNOWLEDGE_MAX_BYTES", 524288),
        amqp_url=_text("AMQP_URL"),
        evolution_base_url=_text("EVOLUTION_BASE_URL", "http://localhost:8080").rstrip("/"),
        evolution_global_api_key=_text("EVOLUTION_GLOBAL_API_KEY"),
        llm_base_url=_text("LLM_BASE_URL", "http://localhost:20128/v1").rstrip("/"),
        llm_api_key=_text("LLM_API_KEY"),
        llm_model=_text("LLM_MODEL"),
        guardrail_model=_text("GUARDRAIL_MODEL"),
        stt_model=_text("STT_MODEL"),
        embeddings_base_url=_text("EMBEDDINGS_BASE_URL", "http://localhost:8081").rstrip("/"),
        embedding_model=_text("EMBEDDING_MODEL", "intfloat/multilingual-e5-small"),
        google_calendar_id=_text("GOOGLE_CALENDAR_ID"),
        google_service_account_file=_text("GOOGLE_SERVICE_ACCOUNT_FILE"),
        timezone=_timezone("GOOGLE_CALENDAR_TIMEZONE", "America/Sao_Paulo"),
        debounce_seconds=_number("DEBOUNCE_SECONDS", 2, float),
        typing_min_seconds=typing_min,
        typing_max_seconds=_number("TYPING_MAX_SECONDS", max(15, typing_min), float, minimum=typing_min),
        allowed_phones=_phones("ALLOWED_PHONES"),
    )


@lru_cache
def get_settings() -> Settings:
    return load_settings()
