"""Cliente do Evolution Go.

A chave global cria e lista instâncias; as demais rotas usam o token da instância. O id e o token ficam só na
Evolution: aqui a instância é achada pelo nome.
"""

import asyncio
from dataclasses import dataclass, field
from uuid import uuid4

import httpx

RETRY_WAITS = (0.5, 2)
INSTANCE_NAME = "secretaria"


class EvolutionError(RuntimeError):
    pass


class EvolutionAuthError(EvolutionError):
    pass


class EvolutionRejected(EvolutionError):
    """Requisição recusada (4xx): repetir não resolve."""


class InstanceMissing(EvolutionError):
    """A instância ainda não foi criada, ou foi removida na Evolution."""


@dataclass(frozen=True)
class Instance:
    id: str
    token: str = field(repr=False)


class EvolutionClient:
    def __init__(self, http: httpx.AsyncClient, base_url: str, global_key: str):
        self._http, self._base_url, self._global_key = http, base_url, global_key
        self._instance: Instance | None = None

    async def _request(self, method: str, path: str, *, key: str, json: dict | None = None, retry: bool = True) -> dict:
        for wait in (*(RETRY_WAITS if retry else ()), None):
            try:
                response = await self._http.request(
                    method, f"{self._base_url}{path}", headers={"apikey": key}, json=json, timeout=30
                )
            except httpx.ConnectError as error:
                failure = EvolutionError(f"{path}: sem conexão ({type(error).__name__})")
            except httpx.HTTPError as error:
                # Pode ter sido processado; repetir aqui arriscaria duplicar
                raise EvolutionError(f"{path}: {type(error).__name__}") from error
            else:
                if response.status_code == 401:
                    raise EvolutionAuthError(f"{path}: chave recusada (401)")
                if response.status_code < 400:
                    body = response.json() if response.content else {}
                    return body if isinstance(body, dict) else {"data": body}
                if response.status_code < 500 and response.status_code not in (408, 429):
                    raise EvolutionRejected(f"{path}: HTTP {response.status_code}")
                failure = EvolutionError(f"{path}: HTTP {response.status_code}")
            if wait is None:
                raise failure
            await asyncio.sleep(wait)
        raise AssertionError("inalcançável")

    async def find_instance(self) -> Instance | None:
        items = (await self._request("GET", "/instance/all", key=self._global_key)).get("data") or []
        found = next((item for item in items if item.get("name") == INSTANCE_NAME), None)
        # A Evolution gera o nome das filas em minúsculas
        self._instance = Instance(str(found["id"]).lower(), found["token"]) if found else None
        return self._instance

    async def ensure_instance(self) -> Instance:
        """Acha a instância ou cria uma."""
        if found := await self.find_instance():
            return found
        body = {
            "name": INSTANCE_NAME, "token": str(uuid4()),
            "advancedSettings": {"ignoreGroups": True, "ignoreStatus": True, "readMessages": False},
        }
        try:
            await self._request("POST", "/instance/create", key=self._global_key, json=body, retry=False)
        except EvolutionError:
            # Pode ter sido criada mesmo assim, por este pedido ou por outro
            if found := await self.find_instance():
                return found
            raise
        if found := await self.find_instance():
            return found
        raise InstanceMissing("a instância criada não apareceu na lista")

    async def _instance_request(self, method: str, path: str, *, json: dict | None = None, retry: bool = True) -> dict:
        instance = self._instance or await self.find_instance()
        if instance is None:
            raise InstanceMissing(f"{path}: instância não criada")
        try:
            return await self._request(method, path, key=instance.token, json=json, retry=retry)
        except EvolutionAuthError:
            # 401 não processa nada: repetir é seguro. A instância pode ter sido trocada
            current = await self.find_instance()
            if current is None:
                raise InstanceMissing(f"{path}: instância removida") from None
            if current == instance:
                raise
            return await self._request(method, path, key=current.token, json=json, retry=retry)

    async def connect(self, phone: str = "") -> dict:
        body = {"subscribe": ["MESSAGE", "CONNECTION"], "immediate": True, "rabbitmqEnable": "enabled"}
        if phone:
            body["phone"] = phone
        return await self._instance_request("POST", "/instance/connect", json=body)

    async def status(self) -> dict:
        return await self._instance_request("GET", "/instance/status")

    async def qr(self) -> dict:
        return await self._instance_request("GET", "/instance/qr")

    async def pair(self, phone: str) -> dict:
        """Sem retentativa: cada chamada gera um código novo e invalida o anterior."""
        body = {"phone": phone, "subscribe": ["MESSAGE", "CONNECTION"]}
        return await self._instance_request("POST", "/instance/pair", json=body, retry=False)

    async def reconnect(self) -> None:
        """Recomeça a sessão. Sem retentativa: cada chamada abre outra."""
        await self._instance_request("POST", "/instance/reconnect", retry=False)

    async def logout(self) -> None:
        await self._instance_request("DELETE", "/instance/logout")

    async def send_text(self, number: str, text: str, message_id: str) -> str:
        """Id definido por nós: um reenvio usa o mesmo id. Devolve o id aceito pelo WhatsApp."""
        body = {"number": number, "text": text, "id": message_id}
        data = (await self._instance_request("POST", "/send/text", json=body)).get("data") or {}
        return (data.get("Info") or {}).get("ID") or message_id

    async def set_presence(self, number: str, state: str = "composing") -> None:
        body = {"number": number, "state": state, "isAudio": False}
        await self._instance_request("POST", "/message/presence", json=body)

    async def mark_read(self, number: str, message_ids: list[str]) -> None:
        await self._instance_request("POST", "/message/markread", json={"number": number, "id": message_ids})
