"""Decisões de ack, retentativa e dead-letter. O broker real (CloudAMQP) é validado na T02."""

import asyncio
import json

import pytest

from src.messaging import rabbitmq
from src.messaging.rabbitmq import DEAD_LETTER, PermanentError, Rabbit


class Exchange:
    def __init__(self, name, log):
        self.name, self.log = name, log

    async def publish(self, message, routing_key, timeout=None):
        if self.log is None:
            raise ConnectionError
        self.log.append((self.name, routing_key, message.headers["x-attempts"]))


class Channel:
    def __init__(self, log):
        self.log, self.default_exchange = log, Exchange("", log)

    async def get_exchange(self, name, ensure=True):
        return Exchange(name, self.log)


class Incoming:
    content_type = "application/json"

    def __init__(self, body=b"{}", attempts=None):
        self.body, self.headers, self.result = body, {} if attempts is None else {"x-attempts": attempts}, None

    async def ack(self):
        self.result = "ack"

    async def nack(self, requeue):
        self.result = "nack"


async def run(message, error=None, log=()):
    rabbit = Rabbit("")
    sent = None if log is None else []
    rabbit._connection, rabbit._channel = object(), Channel(sent)

    async def handler(payload, delivery):
        assert message.result is None  # nunca confirma antes de processar
        if error:
            raise error

    await rabbit.process("origem", message, handler, max_attempts=5)
    return message.result, sent


async def test_success_acks():
    assert await run(Incoming()) == ("ack", [])


@pytest.mark.parametrize("attempts,delay", [(None, 10), (1, 60), (2, 300), (3, 1800)])
async def test_failure_goes_to_retry_with_backoff(attempts, delay):
    result = await run(Incoming(attempts=attempts), RuntimeError("x"))
    assert result == ("ack", [(f"secretaria.retry.{delay}", "origem", (attempts or 0) + 1)])


async def test_last_attempt_permanent_and_bad_json_go_to_dead_letter():
    assert await run(Incoming(attempts=4), RuntimeError("x")) == ("ack", [("", DEAD_LETTER, 5)])
    assert await run(Incoming(), PermanentError("x")) == ("ack", [("", DEAD_LETTER, 1)])
    assert await run(Incoming(body=b"{"), None) == ("ack", [("", DEAD_LETTER, 1)])
    assert await run(Incoming(body=json.dumps([1]).encode())) == ("ack", [("", DEAD_LETTER, 1)])


async def test_message_is_not_lost_when_reschedule_fails():
    assert (await run(Incoming(), RuntimeError("x"), log=None))[0] == "nack"


async def test_broker_down_fails_instead_of_waiting_forever(monkeypatch):
    class Connection:
        async def channel(self, **_):
            await asyncio.sleep(60)

    monkeypatch.setattr(rabbitmq, "PUBLISHER_TIMEOUT", 0.05)
    rabbit = rabbitmq.Rabbit("amqp://x")
    rabbit._connection = Connection()
    with pytest.raises(TimeoutError):
        await rabbit.publish("q", {})
