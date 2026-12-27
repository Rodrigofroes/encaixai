"""Google Calendar via REST, com service account."""

import asyncio
from datetime import datetime
from urllib.parse import quote
from zoneinfo import ZoneInfo

import httpx
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request
from google.oauth2 import service_account

API = "https://www.googleapis.com/calendar/v3"
SCOPES = ["https://www.googleapis.com/auth/calendar"]
Interval = tuple[datetime, datetime]


class CalendarError(RuntimeError):
    def __init__(self, message: str, retryable: bool = True):
        super().__init__(message)
        self.retryable = retryable


class ServiceAccountAuth:
    def __init__(self, path: str):
        self._credentials = service_account.Credentials.from_service_account_file(path, scopes=SCOPES)
        self._lock = asyncio.Lock()

    async def token(self) -> str:
        async with self._lock:
            if not self._credentials.valid:
                try:
                    await asyncio.to_thread(self._credentials.refresh, Request())
                except GoogleAuthError as error:
                    raise CalendarError(f"Autenticação no Google falhou ({type(error).__name__})") from error
            return self._credentials.token


class GoogleCalendar:
    def __init__(self, http: httpx.AsyncClient, auth, calendar_id: str, timezone: ZoneInfo):
        self._http, self._auth, self._timezone = http, auth, timezone
        self._calendar_id = calendar_id
        self._events = f"/calendars/{quote(calendar_id, safe='')}/events"

    async def _request(self, method: str, path: str, *, accept: tuple[int, ...] = (), json: dict | None = None):
        headers = {"Authorization": f"Bearer {await self._auth.token()}"}
        try:
            response = await self._http.request(method, API + path, headers=headers, json=json, timeout=20)
        except httpx.HTTPError as error:
            raise CalendarError(f"Google inacessível ({type(error).__name__})") from error
        if response.status_code >= 400 and response.status_code not in accept:
            raise CalendarError(f"Google respondeu {response.status_code}", retryable=response.status_code != 400)
        return response

    async def upsert_event(self, event_id: str, summary: str, description: str, start: datetime, end: datetime) -> None:
        """Idempotente: se o id já existe (409), atualiza para o estado desejado."""
        body = {
            "summary": summary,
            "description": description,
            "status": "confirmed",
            "start": {"dateTime": start.astimezone(self._timezone).isoformat(), "timeZone": self._timezone.key},
            "end": {"dateTime": end.astimezone(self._timezone).isoformat(), "timeZone": self._timezone.key},
        }
        response = await self._request("POST", self._events, json={"id": event_id, **body}, accept=(409,))
        if response.status_code == 409:
            await self._request("PATCH", f"{self._events}/{event_id}", json=body)

    async def delete_event(self, event_id: str) -> None:
        await self._request("DELETE", f"{self._events}/{event_id}", accept=(404, 410))

    async def busy(self, start: datetime, end: datetime) -> list[Interval]:
        body = {"timeMin": start.isoformat(), "timeMax": end.isoformat(), "items": [{"id": self._calendar_id}]}
        calendars = (await self._request("POST", "/freeBusy", json=body)).json().get("calendars", {})
        entry = calendars.get(self._calendar_id) or next(iter(calendars.values()), {"errors": ["vazio"]})
        if entry.get("errors"):
            # O Google devolve 200 mesmo sem acesso; tratar como livre causaria conflito
            raise CalendarError("Sem acesso ao calendário; verifique o compartilhamento")
        return [
            (datetime.fromisoformat(item["start"]), datetime.fromisoformat(item["end"])) for item in entry.get("busy", [])
        ]
