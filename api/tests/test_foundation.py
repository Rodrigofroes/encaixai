import io
import json
import logging
import re
from dataclasses import fields, replace
from pathlib import Path

import httpx
import pytest

from src.api.main import create_app
from src.config import ConfigError, Settings, load_settings
from src.logs import configure_logging, get_logger, mask_email, mask_phone


def test_config_validates(monkeypatch):
    monkeypatch.setenv("KNOWLEDGE_MAX_BYTES", "abc")
    with pytest.raises(ConfigError):
        load_settings()
    monkeypatch.setenv("KNOWLEDGE_MAX_BYTES", "10")
    with pytest.raises(ConfigError, match="LLM_MODEL, STT_MODEL"):
        replace(load_settings(), llm_model="", stt_model="").require("llm_model", "stt_model")


def test_allowed_phones(monkeypatch):
    monkeypatch.setenv("ALLOWED_PHONES", "+55 (11) 99999-0000, 5521888880000")
    assert load_settings().allowed_phones == {"5511999990000", "5521888880000"}
    monkeypatch.setenv("ALLOWED_PHONES", "")
    assert load_settings().allowed_phones == frozenset()
    with pytest.raises(ConfigError, match="ALLOWED_PHONES"):
        load_settings().require("allowed_phones")
    monkeypatch.setenv("ALLOWED_PHONES", "*")
    assert load_settings().allowed_phones == {"*"}
    for invalid in (",", "abc", "5511999990000,"):
        monkeypatch.setenv("ALLOWED_PHONES", invalid)
        with pytest.raises(ConfigError):
            load_settings()


def test_code_only_uses_existing_settings():
    """O worker não sobe nos testes: um campo removido só apareceria ao iniciá-lo."""
    known = {field.name for field in fields(Settings)} | {"require"}
    used = {
        (str(path), name) for path in Path("src").rglob("*.py")
        for name in re.findall(r"\bsettings\.([a-z_]+)", path.read_text())
    }
    assert len(used) > 20 and not {item for item in used if item[1] not in known}


def test_auth_settings(monkeypatch):
    monkeypatch.setenv("JWT_SECRET", "")
    with pytest.raises(ConfigError, match="JWT_SECRET"):
        create_app(load_settings())
    monkeypatch.setenv("JWT_SECRET", "s" * 32)
    assert "s" * 32 not in repr(load_settings())
    monkeypatch.setenv("CORS_ORIGINS", "https://painel.empresa.com/, http://localhost:3000")
    assert load_settings().cors_origins == {"https://painel.empresa.com", "http://localhost:3000"}
    for name, invalid in (
        ("JWT_SECRET", "s" * 31), ("COOKIE_SECURE", "sim"), ("CORS_ORIGINS", "*"), ("CORS_ORIGINS", "painel.empresa.com"),
        ("ACCESS_TOKEN_MINUTES", "0"), ("REFRESH_TOKEN_DAYS", "0"),
    ):
        with monkeypatch.context() as patch:
            patch.setenv(name, invalid)
            with pytest.raises(ConfigError, match=name):
                load_settings()


def test_module_loggers_follow_configuration():
    from src.api.main import log  # criado na importação, antes de configure_logging

    configure_logging("INFO")
    stream = io.StringIO()
    logging.getLogger().handlers[0].setStream(stream)
    log.info("subiu", jwt_secret="abc123", cookie="def456")
    data = json.loads(stream.getvalue())
    assert (data["component"], data["jwt_secret"], data["cookie"]) == ("api", "***", "***")


def test_logs_hide_secrets():
    configure_logging()
    stream = io.StringIO()
    logging.getLogger().handlers[0].setStream(stream)
    try:
        raise ConnectionError("amqps://user:senha123@host/vhost recusou")
    except ConnectionError:
        get_logger("t").error("falhou", api_key="abc", payload={"instanceToken": "xyz"}, prompt_tokens=3, exc_info=True)
    line = stream.getvalue()
    data = json.loads(line)
    assert not any(secret in line for secret in ("senha123", "abc", "xyz"))
    assert data["prompt_tokens"] == 3 and data["level"] == "error"
    assert mask_phone("5511999998888@s.whatsapp.net") == "***8888"
    assert mask_email("ana@empresa.com") == "a***@empresa.com"


async def test_health_and_errors(settings, rabbit):
    app = create_app(settings, rabbit)

    @app.get("/explode")
    async def explode():
        raise RuntimeError("detalhe interno")

    transport = httpx.ASGITransport(app, raise_app_exceptions=False)
    async with app.router.lifespan_context(app), httpx.AsyncClient(transport=transport, base_url="http://t") as client:
        assert (await client.get("/health/live")).status_code == 200
        response = await client.get("/explode")
        assert response.status_code == 500 and "detalhe" not in response.text
        assert (await client.get("/nada")).json()["error"]["code"] == "not_found"
        rabbit.fail = True
        response = await client.get("/health/ready")
        assert response.status_code == 503
        assert response.json()["dependencies"]["postgres"] == "ok"
        assert response.json()["dependencies"]["rabbitmq"] == "erro"
