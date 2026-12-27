"""Conexão do número pela API, com a Evolution falsa que imita o comportamento da 0.7.3."""

import io
import logging
from datetime import UTC, datetime, timedelta

import httpx
import pytest

from src.api.main import create_app
from src.messaging.evolution_go import EvolutionClient
from src.services.whatsapp import WhatsAppService
from tests.fakes import FakeEvolution, sign_in

URL = "/whatsapp/connection"
PHONE = {"phone": "+55 (11) 90000-0001"}
QR = "data:image/png;base64,QRSECRETO1"


@pytest.fixture
async def api(settings, rabbit, sessions):
    app, evolution = create_app(settings, rabbit), FakeEvolution()
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=httpx.MockTransport(evolution)) as http,
        httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="https://t/api/v1") as client,
    ):
        app.state.whatsapp = WhatsAppService(EvolutionClient(http, "http://evo", "chave-global"), True, wait=0)
        await sign_in(client)  # usuário comum: não é só para admin
        client.evolution, client.app = evolution, app
        yield client
    assert evolution.misuses == 0


async def test_qr_and_code_together(api):
    api.evolution.qr_after = 2
    response = await api.post(URL, json=PHONE)
    assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
    data = response.json()["data"]
    expires_at = data.pop("expires_at")
    assert timedelta(seconds=100) < datetime.fromisoformat(expires_at) - datetime.now(UTC) < timedelta(seconds=121)
    assert data == {"status": "waiting", "name": None, "qr_code": QR, "pairing_code": "ABCD-1001"}
    assert api.evolution.bodies["pair"]["phone"] == "5511900000001"
    assert api.evolution.bodies["connect"] == {
        "subscribe": ["MESSAGE", "CONNECTION"], "immediate": True, "rabbitmqEnable": "enabled",
    }
    assert api.evolution.calls.index("connect") < api.evolution.calls.index("qr") < api.evolution.calls.index("pair")

    current = (await api.get("/whatsapp")).json()["data"]
    assert current == {"status": "waiting", "name": None, "qr_code": QR, "pairing_code": "ABCD-1001", "expires_at": expires_at}
    api.evolution.logged = True
    assert (await api.get("/whatsapp")).json()["data"] == {"status": "connected", "name": "Barber", "qr_code": None, "pairing_code": None, "expires_at": None}


async def test_stale_qr_is_not_returned(api):
    api.evolution.session, api.evolution.stale = 2, 1  # sessão nova, mas ainda responde o QR anterior
    assert (await api.post(URL, json={})).json()["data"]["qr_code"].endswith("QRSECRETO2")


async def test_running_cycle_is_reused(api):
    await api.post(URL, json=PHONE)
    data = (await api.post(URL, json=PHONE)).json()["data"]
    assert data["qr_code"] == QR and data["pairing_code"] == "ABCD-1002"
    assert not {"logout", "reconnect"} & set(api.evolution.calls)


async def test_ended_cycle_is_restarted(api):
    api.evolution.online = api.evolution.ended = True
    data = (await api.post(URL, json=PHONE)).json()["data"]
    assert data["qr_code"].endswith("QRSECRETO2") and data["pairing_code"].startswith("ABCD-2")
    assert api.evolution.calls.count("reconnect") == 1


async def test_session_replaced_while_waiting(api):
    await api.post(URL, json=PHONE)
    api.evolution.session = 2
    for _ in range(2):
        data = (await api.get("/whatsapp")).json()["data"]
        assert data["qr_code"].endswith("QRSECRETO2") and data["pairing_code"] == "ABCD-2002"
    assert api.evolution.calls.count("pair") == 2  # um código por sessão, não por consulta


async def test_only_a_pending_request_is_waiting(api):
    api.evolution.online = True  # a Evolution gera QR Codes sozinha, sem ninguém ter pedido
    assert (await api.get("/whatsapp")).json()["data"]["status"] == "disconnected"
    await api.post(URL, json=PHONE)
    api.app.state.whatsapp._pending.expires_at = datetime.now(UTC)
    data = (await api.get("/whatsapp")).json()["data"]
    assert data["status"] == "disconnected" and data["qr_code"] is None and data["pairing_code"] is None


async def test_without_phone_only_qr(api):
    for kwargs in ({}, {"json": {}}):
        data = (await api.post(URL, **kwargs)).json()["data"]
        assert "QRSECRETO" in data["qr_code"] and data["pairing_code"] is None
    assert "pair" not in api.evolution.calls


async def test_code_failure_keeps_qr_and_is_not_repeated(api):
    api.evolution.pair_fails = True
    data = (await api.post(URL, json=PHONE)).json()["data"]
    assert data["qr_code"] == QR and data["pairing_code"] is None
    assert api.evolution.calls.count("pair") == 1


async def test_already_connected(api):
    api.evolution.online = api.evolution.logged = True
    response = await api.post(URL, json=PHONE)
    assert response.status_code == 409
    assert set(api.evolution.calls) == {"status"}


async def test_session_restored_while_connecting(api):
    api.evolution.logged = True  # credenciais salvas, socket fechado
    assert (await api.post(URL, json=PHONE)).status_code == 409
    assert "pair" not in api.evolution.calls


async def test_disconnect_and_cancel(api):
    assert (await api.delete(URL)).status_code == 204  # nada a fazer
    await api.post(URL, json=PHONE)
    assert (await api.delete(URL)).status_code == 204  # cancela: esquece o pedido, sem interromper o ciclo
    assert (await api.get("/whatsapp")).json()["data"]["status"] == "disconnected"
    assert "logout" not in api.evolution.calls
    api.evolution.logged = True
    assert (await api.delete(URL)).status_code == 204
    assert (await api.get("/whatsapp")).json()["data"]["status"] == "disconnected"
    assert api.evolution.calls.count("logout") == 1


async def test_no_qr_available(api):
    api.evolution.online = api.evolution.ended = True
    api.evolution.qr_after = 99
    response = await api.post(URL, json={})
    assert response.status_code == 503 and response.json()["error"]["code"] == "unavailable"


@pytest.mark.parametrize("body", [{"phone": "123"}, {"phone": 5511900000001}, {"phone": ""}, {"x": 1}])
async def test_invalid_body(api, body):
    assert (await api.post(URL, json=body)).status_code == 422
    assert api.evolution.calls == []


async def test_evolution_down_or_not_configured(api):
    api.evolution.down = True
    for call in (api.get("/whatsapp"), api.post(URL, json=PHONE), api.delete(URL)):
        assert (await call).status_code == 503
    api.app.state.whatsapp = WhatsAppService(EvolutionClient(None, "http://evo", ""), configured=False)
    assert (await api.get("/whatsapp")).status_code == 503


async def test_nothing_sensitive_in_logs(api):
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    root = logging.getLogger()
    root.addHandler(handler)
    try:
        await api.post(URL, json=PHONE)
        api.evolution.pair_fails = True
        await api.post(URL, json=PHONE)
        await api.delete(URL)
    finally:
        root.removeHandler(handler)
    logged = stream.getvalue()
    assert "aguardando leitura" in logged
    for secret in ("QRSECRETO", "ABCD-", "5511900000001", "token-instancia", "chave-global"):
        assert secret not in logged


async def test_instance_is_created_on_first_connection(api):
    api.evolution.instances = [{"id": "ID-9", "name": "de-outro-sistema", "token": "outro"}]
    assert (await api.get("/whatsapp")).json()["data"]["status"] == "disconnected"
    assert (await api.delete(URL)).status_code == 204
    assert "create" not in api.evolution.calls  # consultar não cria
    for _ in range(2):
        assert (await api.post(URL, json=PHONE)).json()["data"]["qr_code"] == QR
    assert api.evolution.calls.count("create") == 1
    body = api.evolution.bodies["create"]
    assert body["name"] == "secretaria" and len(body["token"]) == 36
    assert body["advancedSettings"] == {"ignoreGroups": True, "ignoreStatus": True, "readMessages": False}
    assert api.evolution.keys == {body["token"]}


async def test_instance_removed_outside_is_created_again(api):
    await api.post(URL, json=PHONE)
    api.evolution.instances, api.evolution.online = [], False
    assert (await api.get("/whatsapp")).json()["data"]["status"] == "disconnected"
    assert (await api.post(URL, json=PHONE)).json()["data"]["status"] == "waiting"
    assert api.evolution.calls.count("create") == 1


async def test_instance_not_created(api):
    api.evolution.instances, api.evolution.create_fails = [], True
    assert (await api.post(URL, json=PHONE)).status_code == 503
    assert api.evolution.calls == ["create"]  # sem repetir
