"""O worker segue a instância que a API cria, sem id nem token no .env."""

import httpx
import pytest

from src.messaging.evolution_go import EvolutionClient
from src.worker.instance import InstanceWatcher
from tests.fakes import FakeEvolution


@pytest.fixture
async def world():
    evolution, active, fail = FakeEvolution(), [], []

    async def subscribe(instance):
        if fail:
            raise ConnectionError("fila fora do ar")
        active.append(instance.id)

        async def stop():
            active.remove(instance.id)

        return [stop]

    async with httpx.AsyncClient(transport=httpx.MockTransport(evolution)) as http:
        client = EvolutionClient(http, "http://evo", "chave-global")
        yield evolution, InstanceWatcher(client, subscribe), active, fail, client


async def test_follows_the_instance(world):
    evolution, watcher, active, _, _ = world
    first, evolution.instances = evolution.instances, []
    await watcher.check()
    assert active == []
    evolution.instances = first
    for _ in range(2):
        await watcher.check()
        assert active == ["id-1"]  # em minúsculas, como no nome das filas, e uma vez só
    evolution.down = True
    await watcher.check()
    assert active == ["id-1"]  # Evolution fora do ar não é instância removida
    evolution.down, evolution.instances = False, [{"id": "ID-2", "name": "secretaria", "token": "novo"}]
    await watcher.check()
    assert active == ["id-2"]
    evolution.instances = []
    await watcher.check()
    assert active == []


async def test_subscription_failure_is_tried_again(world):
    _, watcher, active, fail, _ = world
    fail.append(True)
    with pytest.raises(ConnectionError):
        await watcher.check()
    fail.clear()
    await watcher.check()
    assert active == ["id-1"]


async def test_message_uses_the_new_token_after_the_instance_is_replaced(world):
    evolution, _, _, _, client = world
    await client.send_text("5511900000001", "um", "A")
    evolution.instances = [{"id": "ID-2", "name": "secretaria", "token": "novo"}]
    await client.send_text("5511900000001", "dois", "B")
    assert [m["text"] for m in evolution.sent] == ["um", "dois"]
    assert evolution.keys == {"token-instancia", "novo"}
