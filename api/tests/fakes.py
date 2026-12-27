"""Servidores HTTP falsos (Google e Evolution) e um modelo com respostas roteirizadas."""

import json

import httpx
from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage
from langchain_core.outputs import ChatGeneration, ChatResult


class FakeGoogle:
    def __init__(self):
        self.events, self.busy, self.fail_writes, self.fail_busy, self.no_access = {}, [], 0, False, False

    async def token(self):
        return "t"

    def __call__(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        body = json.loads(request.content) if request.content else {}
        if path.endswith("/freeBusy"):
            if self.fail_busy:
                return httpx.Response(503)
            if self.no_access:
                return httpx.Response(200, json={"calendars": {"cal": {"errors": [{"reason": "notFound"}]}}})
            busy = self.busy + [
                {"start": e["start"]["dateTime"], "end": e["end"]["dateTime"]} for e in self.events.values()
            ]
            return httpx.Response(200, json={"calendars": {"cal": {"busy": busy}}})
        if self.fail_writes:
            self.fail_writes -= 1
            return httpx.Response(503)
        event_id = path.rsplit("/", 1)[-1]
        if request.method == "POST":
            if body["id"] in self.events:
                return httpx.Response(409)
            self.events[body["id"]] = body
        elif request.method == "PATCH":
            self.events[event_id] |= body
        elif self.events.pop(event_id, None) is None:
            return httpx.Response(410)
        return httpx.Response(200, json={})


class FakeEvolution:
    def __init__(self):
        self.sent, self.statuses, self.keys, self.typing = [], [], set(), []
        # Conexão: online = socket aberto; logged = pareado; qr_after = consultas até o QR ficar pronto
        self.online = self.logged = self.pair_fails = self.down = False
        self.qr_after, self.calls, self.bodies, self.misuses = 0, [], {}, 0
        self.session, self.stale = 1, 0  # stale = leituras que ainda trazem o QR da sessão anterior
        self.instances = [{"id": "ID-1", "name": "secretaria", "token": "token-instancia"}]
        self.create_fails = False
        self.ended = False  # o ciclo de QR Codes acabou e a sessão ficou parada

    def __call__(self, request: httpx.Request) -> httpx.Response:
        key, path = request.headers["apikey"], request.url.path
        body = json.loads(request.content) if request.content else {}
        if self.down:
            return httpx.Response(401, json={"error": "not authorized"})
        if path in ("/instance/all", "/instance/create"):
            return self._manage(path.rsplit("/", 1)[-1], key, body)
        self.keys.add(key)
        if key not in {item["token"] for item in self.instances}:
            return httpx.Response(401, json={"error": "not authorized"})
        if request.url.path.startswith("/instance/"):
            return self._instance(request.url.path.rsplit("/", 1)[-1], body)
        if path == "/message/presence":
            self.typing.append(body["number"])
        if path != "/send/text":
            return httpx.Response(200, json={"message": "success"})
        if self.statuses and (status := self.statuses.pop(0)) != 200:
            return httpx.Response(status, json={})
        self.sent.append(body)
        return httpx.Response(200, json={"data": {"Info": {"ID": body["id"]}}, "message": "success"})

    def _manage(self, action: str, key: str, body: dict) -> httpx.Response:
        if key != "chave-global":
            return httpx.Response(401, json={"error": "not authorized"})
        if action == "create":
            self.calls.append(action)
            self.bodies[action] = body
            if self.create_fails or body["name"] in {item["name"] for item in self.instances}:
                return httpx.Response(500, json={"error": "instance already exists"})
            self.instances.append({"id": f"ID-{len(self.calls)}", "name": body["name"], "token": body["token"]})
        return httpx.Response(200, json={"data": self.instances, "message": "success"})

    def _instance(self, action: str, body: dict) -> httpx.Response:
        """Como a Evolution 0.7.3. misuses conta o que abre sessão a mais ou interrompe um ciclo de QR Codes."""
        self.calls.append(action)
        self.bodies[action] = body
        ok = httpx.Response(200, json={"data": {}, "message": "success"})
        if action == "status":
            name = "Barber" if self.logged else ""
            return httpx.Response(200, json={"data": {"Connected": self.online, "LoggedIn": self.logged, "Name": name}})
        if action == "connect":
            self.online = True
            return ok
        if action == "reconnect":
            self.misuses += self.online and not self.ended
            self.online, self.ended, self.session = True, False, self.session + 1
            return ok
        if action == "logout":
            self.misuses += not (self.online and self.logged)
            self.logged, self.session = False, self.session + 1
            return ok
        if action == "pair":
            if self.pair_fails:
                return httpx.Response(500, json={"error": "pairing failed"})
            code = f"ABCD-{self.session}{self.calls.count('pair'):03}"
            return httpx.Response(200, json={"data": {"PairingCode": code}, "message": "success"})
        self.misuses += not self.online or self.logged
        if self.qr_after or self.ended:
            self.qr_after -= bool(self.qr_after)
            return httpx.Response(400, json={"error": "no QR code available"})
        number = self.session - bool(self.stale)
        self.stale -= bool(self.stale)
        data = {"qrcode": f"data:image/png;base64,QRSECRETO{number}", "code": f"2@{len(self.calls)},chaves{number}"}
        return httpx.Response(200, json={"data": data})


class ScriptedModel(BaseChatModel):
    """Cada item do roteiro é uma AIMessage, uma exceção ou uma função das mensagens recebidas."""

    script: list
    seen: list = []

    @property
    def _llm_type(self):
        return "scripted"

    def bind_tools(self, tools, **kwargs):
        return self

    def _generate(self, messages, stop=None, run_manager=None, **kwargs):
        self.seen.append(messages)
        step = self.script.pop(0)
        if callable(step):
            step = step(messages)
        if isinstance(step, Exception):
            raise step
        return ChatResult(generations=[ChatGeneration(message=step)])


def call(name: str, **args) -> AIMessage:
    return AIMessage("", tool_calls=[{"name": name, "args": args, "id": f"call_{name}"}])


PASSWORD = "senha de teste 123"


async def sign_in(client, role="user", email=None) -> str:
    """Cria o usuário e faz o login real; os cookies ficam no client. Devolve o id."""
    email = email or f"{role}@t.com"
    app = client._transport.app
    data = {"name": role, "email": email, "password": PASSWORD, "role": role}
    user = await app.state.users.create(data)
    response = await client.post("https://t/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200, response.text
    return str(user.id)
