"""Logs JSON em stdout, com segredos removidos de qualquer campo."""

import logging
import re
import sys

import structlog

_URL_CREDENTIALS = re.compile(r"(\w+://)[^\s/@]+@")
_SECRET_KEY = re.compile(r"token|api_?key|password|secret|authorization|cookie|base64|amqp_url", re.I)
_NOT_SECRET = {"prompt_tokens", "completion_tokens"}


def _scrub(value):
    if isinstance(value, str):
        return _URL_CREDENTIALS.sub(r"\1***@", value)
    if isinstance(value, dict):
        return {
            k: "***" if _SECRET_KEY.search(str(k)) and k not in _NOT_SECRET else _scrub(v)
            for k, v in value.items()
        }
    if isinstance(value, (list, tuple)):
        return [_scrub(v) for v in value]
    return value


def redact(_logger, _method, event_dict):
    return _scrub(event_dict)


def mask_phone(phone: str) -> str:
    digits = re.sub(r"\D", "", phone.split("@")[0])
    return f"***{digits[-4:]}" if len(digits) > 4 else "***"


def mask_email(email: str) -> str:
    name, _, domain = email.partition("@")
    return f"{name[:1]}***@{domain}"


def configure_logging(level: str = "INFO") -> None:
    shared = [
        structlog.contextvars.merge_contextvars,
        structlog.stdlib.add_log_level,
        structlog.processors.TimeStamper(fmt="iso", utc=True),
    ]
    final = [
        structlog.processors.format_exc_info,
        redact,
        structlog.processors.JSONRenderer(ensure_ascii=False),
    ]
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(
        structlog.stdlib.ProcessorFormatter(
            foreign_pre_chain=shared,
            processors=[structlog.stdlib.ProcessorFormatter.remove_processors_meta, *final],
        )
    )
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level if level in logging.getLevelNamesMapping() else "INFO")
    for name in ("httpx", "httpcore", "aio_pika", "aiormq", "googleapiclient", "openai"):
        logging.getLogger(name).setLevel(logging.WARNING)
    for name in ("uvicorn", "uvicorn.error", "uvicorn.access"):
        logger = logging.getLogger(name)
        logger.handlers, logger.propagate = [], True
    structlog.configure(
        processors=[*shared, structlog.stdlib.ProcessorFormatter.wrap_for_formatter],
        logger_factory=structlog.stdlib.LoggerFactory(),
        wrapper_class=structlog.stdlib.BoundLogger,
        cache_logger_on_first_use=False,
    )


def get_logger(component: str):
    # Sem .bind(): ele fixaria a configuração do momento da importação, sem JSON e sem remover segredos
    return structlog.stdlib.get_logger(component, component=component)
