"""Erros de aplicação, convertidos para o formato único da API."""


class AppError(Exception):
    status = 500
    code = "internal_error"
    headers: dict[str, str] | None = None

    def __init__(self, message: str, details: list[dict] | None = None):
        super().__init__(message)
        self.message = message
        self.details = details


class InvalidRequest(AppError):
    status, code = 400, "invalid_request"


class Unauthorized(AppError):
    status, code = 401, "unauthorized"


class Forbidden(AppError):
    status, code = 403, "forbidden"


class NotFound(AppError):
    status, code = 404, "not_found"


class Conflict(AppError):
    status, code = 409, "conflict"


class PayloadTooLarge(AppError):
    status, code = 413, "payload_too_large"


class TooManyRequests(AppError):
    status, code = 429, "rate_limited"

    def __init__(self, message: str, retry_after: int):
        super().__init__(message)
        self.headers = {"Retry-After": str(retry_after)}


class Unavailable(AppError):
    status, code = 503, "unavailable"


class ValidationFailed(AppError):
    status, code = 422, "validation_error"

    @classmethod
    def field(cls, field: str, message: str, code: str = "invalid_format"):
        return cls("Falha de validação", [{"field": field, "message": message, "code": code}])
