"""Leitura e validação própria de corpos JSON."""

import re
from datetime import date, datetime, time
from uuid import UUID
from zoneinfo import ZoneInfo

from src.errors import ValidationFailed

_TIME = re.compile(r"([01][0-9]|2[0-3]):[0-5][0-9]")
_DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
_EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+")
_PHONE = re.compile(r"[0-9]{10,15}")
_MISSING = object()


def _storable(value: str) -> bool:
    """Recusa o que o Postgres não grava: nulo e metade de par substituto (\\ud800)."""
    try:
        return b"\x00" not in value.encode()
    except UnicodeEncodeError:
        return False


class Reader:
    """Lê os campos de um corpo JSON e junta todos os erros antes de recusar."""

    def __init__(self, data: dict, allowed: tuple[str, ...], prefix: str = ""):
        self._data, self._prefix, self.errors = data, prefix, []
        for name in data:
            if name not in allowed:
                self.fail(str(name)[:60], "Campo desconhecido", "unknown_field")

    def fail(self, field: str, message: str, code: str = "invalid_value") -> None:
        self.errors.append({"field": self._prefix + field, "message": message, "code": code})

    def has(self, field: str) -> bool:
        return field in self._data

    def _get(self, field: str, required: bool):
        value = self._data.get(field, _MISSING)
        if value is _MISSING:
            if required:
                self.fail(field, "Campo obrigatório", "required")
            return None
        return value

    def text(self, field: str, limit: int, required: bool = True) -> str | None:
        value = self._get(field, required)
        if value is None and (not required or not self.has(field)):
            return None
        # Uma linha só: o texto entra nas instruções do agente
        clean = " ".join(value.split()) if isinstance(value, str) else ""
        if not _storable(clean) or len(clean) > limit or (required and not clean):
            self.fail(field, f"Deve ser um texto de até {limit} caracteres")
        elif not isinstance(value, str):
            self.fail(field, "Deve ser um texto")
        return clean or None

    def paragraph(self, field: str, limit: int) -> str | None:
        """Texto opcional que mantém as quebras de linha. Só para uso interno, nunca nas instruções do agente."""
        value = self._get(field, False)
        if value is None:
            return None
        if not isinstance(value, str) or not _storable(value) or len(value.strip()) > limit:
            self.fail(field, f"Deve ser um texto de até {limit} caracteres")
            return None
        return value.strip() or None

    def uuid(self, field: str) -> UUID | None:
        value = self._get(field, True)
        if not self.has(field):
            return None
        try:
            return UUID(value)
        except (ValueError, TypeError, AttributeError):
            self.fail(field, "Identificador inválido")
            return None

    def instant(self, field: str, timezone: ZoneInfo) -> datetime | None:
        """Dia e hora. Sem fuso, vale o da empresa."""
        value = self._get(field, True)
        if not self.has(field):
            return None
        try:
            parsed = datetime.fromisoformat(value)
            if not 2000 < parsed.year < 2100 or parsed.second or parsed.microsecond:
                raise ValueError
        except (ValueError, TypeError):
            self.fail(field, "Use uma data e hora válidas, AAAA-MM-DDTHH:MM")
            return None
        return (parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone)).astimezone(timezone)

    def email(self, field: str, required: bool = True) -> str | None:
        value = self._get(field, required)
        if value is None and (not required or not self.has(field)):
            return None
        clean = value.strip().lower() if isinstance(value, str) else ""
        if len(clean) > 254 or not _EMAIL.fullmatch(clean):
            self.fail(field, "Use um email válido")
            return None
        return clean

    def phone(self, field: str, required: bool = True) -> str | None:
        """Aceita espaços, +, parênteses e hífen; devolve só os dígitos."""
        value = self._get(field, required)
        if value is None and (not required or not self.has(field)):
            return None
        clean = re.sub(r"[\s+().-]", "", value) if isinstance(value, str) else ""
        if not _PHONE.fullmatch(clean):
            self.fail(field, "Use o número com DDI e DDD, como 5511900000001")
            return None
        return clean

    def password(self, field: str, required: bool = True, minimum: int = 6) -> str | None:
        """Sem ajustes no texto: espaços fazem parte da senha."""
        value = self._get(field, required)
        if value is None and (not required or not self.has(field)):
            return None
        if not isinstance(value, str) or not _storable(value) or not minimum <= len(value) <= 128:
            self.fail(field, f"Deve ter de {minimum} a 128 caracteres")
            return None
        return value

    def choice(self, field: str, options: tuple[str, ...], default: str) -> str:
        value = self._data.get(field, default)
        if value not in options:
            self.fail(field, "Use: " + ", ".join(options))
            return default
        return value

    def integer(self, field: str, low: int, high: int, required: bool = True) -> int | None:
        value = self._get(field, required)
        if value is None and (not required or not self.has(field)):
            return None
        if not isinstance(value, int) or isinstance(value, bool) or not low <= value <= high:
            self.fail(field, f"Deve ser um inteiro entre {low} e {high}")
            return None
        return value

    def boolean(self, field: str, default: bool) -> bool:
        value = self._data.get(field, default)
        if not isinstance(value, bool):
            self.fail(field, "Deve ser true ou false")
            return default
        return value

    def clock(self, field: str, required: bool = True) -> time | None:
        value = self._get(field, required)
        if value is None and (not required or not self.has(field)):
            return None
        if not isinstance(value, str) or not _TIME.fullmatch(value):
            self.fail(field, "Use HH:MM, de 00:00 a 23:59")
            return None
        return time.fromisoformat(value)

    def day(self, field: str) -> date | None:
        value = self._get(field, True)
        if not self.has(field):
            return None
        try:
            if not isinstance(value, str) or not _DATE.fullmatch(value):
                raise ValueError
            parsed = date.fromisoformat(value)
            if not 2000 <= parsed.year <= 2100:
                raise ValueError
            return parsed
        except ValueError:
            self.fail(field, "Use uma data válida, AAAA-MM-DD")
            return None

    def finish(self) -> None:
        if self.errors:
            raise ValidationFailed("Falha de validação", self.errors)
