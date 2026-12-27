"""API administrativa. Uso: uv run --env-file .env uvicorn src.api.main:create_app --factory"""

from contextlib import asynccontextmanager

import httpx
from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from starlette.exceptions import HTTPException

from src.api.deps import check_origin
from src.api.routes import appointments, auth, business_hours, contacts, conversations, documents, health, holidays, services, users, whatsapp
from src.config import Settings, get_settings
from src.db.session import create_engine, create_session_factory
from src.errors import AppError, ValidationFailed
from src.llm.embeddings import EmbeddingsClient
from src.logs import configure_logging, get_logger
from src.messaging.evolution_go import EvolutionClient
from src.messaging.rabbitmq import Rabbit
from src.services.appointments import AppointmentService
from src.services.auth import AuthService, Passwords
from src.services.catalog import CatalogService
from src.services.contacts import ContactService
from src.services.conversations import ConversationService
from src.services.documents import DocumentService
from src.services.scheduling import SchedulingService
from src.services.users import UserService
from src.services.whatsapp import WhatsAppService
from src.tools.calendar import GoogleCalendar, ServiceAccountAuth

log = get_logger("api")
HTTP_CODES = {
    400: "invalid_request", 401: "unauthorized", 403: "forbidden", 404: "not_found", 405: "method_not_allowed",
    409: "conflict", 413: "payload_too_large", 429: "rate_limited", 503: "unavailable",
}


def _error(status: int, code: str, message: str, details=None, headers=None) -> JSONResponse:
    body = {"code": code, "message": message}
    if details:
        body["details"] = details
    return JSONResponse({"error": body}, status_code=status, headers=headers)


def _register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def on_app_error(_: Request, error: AppError):
        return _error(error.status, error.code, error.message, error.details, error.headers)

    @app.exception_handler(RequestValidationError)
    async def on_request_validation(_: Request, error: RequestValidationError):
        details = [
            {"field": str(e["loc"][-1]), "message": "Campo ausente ou inválido", "code": e["type"]} for e in error.errors()
        ]
        return _error(ValidationFailed.status, ValidationFailed.code, "Falha de validação", details)

    @app.exception_handler(HTTPException)
    async def on_http_error(_: Request, error: HTTPException):
        return _error(error.status_code, HTTP_CODES.get(error.status_code, "http_error"), str(error.detail), headers=error.headers)

    @app.exception_handler(Exception)
    async def on_unexpected(request: Request, error: Exception):
        log.error("erro inesperado", path=request.url.path, exc_info=error)
        return _error(500, "internal_error", "Erro interno")


def _scheduling(settings: Settings, sessions, http: httpx.AsyncClient, queue) -> SchedulingService | None:
    if not (settings.google_calendar_id and settings.google_service_account_file):
        return None
    try:
        auth = ServiceAccountAuth(settings.google_service_account_file)
    except (OSError, ValueError) as error:  # o resto da API funciona sem o Google
        log.error("service account não lida", error=type(error).__name__)
        return None
    calendar = GoogleCalendar(http, auth, settings.google_calendar_id, settings.timezone)
    return SchedulingService(sessions, calendar, queue, settings.timezone)


def create_app(settings: Settings | None = None, rabbit=None) -> FastAPI:
    settings = settings or get_settings()
    settings.require("jwt_secret", "database_url")
    configure_logging(settings.log_level)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        engine = create_engine(settings.database_url)
        sessions = create_session_factory(engine)
        queue = rabbit or Rabbit(settings.amqp_url)
        async with httpx.AsyncClient() as http:

            async def check_database():
                async with sessions() as session:
                    await session.execute(text("SELECT 1"))

            async def check_router():
                headers = {"Authorization": f"Bearer {settings.llm_api_key}"}
                (await http.get(f"{settings.llm_base_url}/models", headers=headers, timeout=5)).raise_for_status()

            passwords = Passwords()
            app.state.auth = AuthService(sessions, settings, passwords)
            app.state.users = UserService(sessions, passwords)
            app.state.documents = DocumentService(sessions, queue, settings.storage_dir)
            app.state.catalog = CatalogService(sessions, settings.timezone)
            app.state.conversations = ConversationService(sessions)
            app.state.contacts = ContactService(sessions)
            app.state.appointments = AppointmentService(sessions, _scheduling(settings, sessions, http, queue), settings.timezone)
            evolution = EvolutionClient(http, settings.evolution_base_url, settings.evolution_global_api_key)
            app.state.whatsapp = WhatsAppService(evolution, configured=bool(settings.evolution_global_api_key))
            app.state.health_checks = {
                "postgres": check_database,
                "rabbitmq": queue.ping,
                "embeddings": EmbeddingsClient(http, settings.embeddings_base_url, settings.embedding_model).ping,
                "9router": check_router,
            }
            yield
        await queue.close()
        await engine.dispose()

    app = FastAPI(title="Encaixaí", version="0.1.0", lifespan=lifespan, dependencies=[Depends(check_origin)])
    app.state.settings = settings
    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware, allow_origins=sorted(settings.cors_origins), allow_credentials=True,
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Content-Type"],
        )
    _register_error_handlers(app)
    app.include_router(health.router)
    for module in (
        auth, users, documents, services, business_hours, holidays, whatsapp, conversations, appointments, contacts,
    ):
        app.include_router(module.router)
    return app
