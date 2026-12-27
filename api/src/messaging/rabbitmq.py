"""RabbitMQ (CloudAMQP): uma conexão por processo, ack manual, retentativa e dead-letter.

A retentativa é feita pela aplicação, e não por policy: em falha, a mensagem vai para
uma fila de espera com TTL e volta para a fila de origem. Isso também cobre as filas do
Evolution, cujos argumentos são definidos por ele e não podem ser alterados aqui.
"""

import asyncio
import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

import aio_pika
from aio_pika.abc import AbstractIncomingMessage

from src.logs import get_logger

log = get_logger("rabbitmq")

CALENDAR_SYNC = "calendar.sync"
KNOWLEDGE_INGEST = "knowledge.ingest"
DEAD_LETTER = "secretaria.dlq"
RETRY_DELAYS = (10, 60, 300, 1800)  # segundos; o último valor se repete
QUORUM = {"x-queue-type": "quorum"}
# Precisam ser idênticos aos do Evolution Go, senão a declaração falha (PRECONDITION_FAILED)
EVOLUTION_ARGS = {"x-queue-type": "quorum", "x-ha-policy": "all"}
PUBLISHER_TIMEOUT = 15  # sem isto, com o broker fora, o canal espera para sempre
ATTEMPTS_HEADER = "x-attempts"

Handler = Callable[[dict, "Delivery"], Awaitable[None]]


class PermanentError(Exception):
    """Retentar não resolve: vai direto para o dead-letter."""


@dataclass(frozen=True)
class Delivery:
    queue: str
    attempt: int
    max_attempts: int

    @property
    def is_last(self) -> bool:
        return self.attempt >= self.max_attempts


def retry_delay(attempt: int) -> int:
    return RETRY_DELAYS[min(attempt, len(RETRY_DELAYS)) - 1]


def retry_name(delay: int) -> str:
    return f"secretaria.retry.{delay}"


class Rabbit:
    def __init__(self, url: str):
        self._url = url
        self._connection = None
        self._channel = None
        self._lock = asyncio.Lock()

    async def _publisher(self):
        async with asyncio.timeout(PUBLISHER_TIMEOUT), self._lock:
            if self._connection is None:
                self._connection = await aio_pika.connect_robust(self._url, timeout=10)
            if self._channel is None:
                channel = await self._connection.channel(publisher_confirms=True)
                await self._declare_topology(channel)
                self._channel = channel
            return self._channel

    async def _declare_topology(self, channel) -> None:
        for name in (CALENDAR_SYNC, KNOWLEDGE_INGEST, DEAD_LETTER):
            await channel.declare_queue(name, durable=True, arguments=QUORUM)
        for delay in RETRY_DELAYS:
            exchange = await channel.declare_exchange(
                retry_name(delay), aio_pika.ExchangeType.FANOUT, durable=True
            )
            # Sem x-dead-letter-routing-key: a mensagem volta com a routing key original,
            # que é o nome da fila de origem.
            queue = await channel.declare_queue(
                retry_name(delay),
                durable=True,
                arguments={**QUORUM, "x-message-ttl": delay * 1000, "x-dead-letter-exchange": ""},
            )
            await queue.bind(exchange)

    async def ping(self) -> None:
        channel = await self._publisher()
        if self._connection.is_closed or channel.is_closed:
            raise ConnectionError("RabbitMQ desconectado")

    async def publish(self, queue: str, payload: dict) -> None:
        channel = await self._publisher()
        await channel.default_exchange.publish(
            aio_pika.Message(
                json.dumps(payload).encode(),
                content_type="application/json",
                delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
            ),
            routing_key=queue,
            timeout=10,
        )

    async def consume(
        self, queue: str, handler: Handler, *, prefetch: int = 5, max_attempts: int = 5, arguments: dict = QUORUM
    ) -> Callable[[], Awaitable[None]]:
        """Devolve como parar. O canal continua aberto, para confirmar o que já estava em andamento."""
        await self._publisher()
        channel = await self._connection.channel()
        await channel.set_qos(prefetch_count=prefetch)
        declared = await channel.declare_queue(queue, durable=True, arguments=arguments)

        async def on_message(message: AbstractIncomingMessage) -> None:
            await self.process(queue, message, handler, max_attempts)

        tag = await declared.consume(on_message)
        log.info("consumindo", queue=queue)

        async def stop() -> None:
            await declared.cancel(tag)
            log.info("consumo encerrado", queue=queue)

        return stop

    async def process(
        self, queue: str, message: AbstractIncomingMessage, handler: Handler, max_attempts: int
    ) -> None:
        """Só confirma depois de processar ou de reagendar com sucesso."""
        delivery = Delivery(queue, int(message.headers.get(ATTEMPTS_HEADER) or 0) + 1, max_attempts)
        try:
            try:
                payload = json.loads(message.body)
            except ValueError:
                raise PermanentError("corpo não é JSON") from None
            if not isinstance(payload, dict):
                raise PermanentError("corpo não é um objeto JSON")
            await handler(payload, delivery)
        except Exception as error:
            permanent = isinstance(error, PermanentError)
            log.error("falha ao processar", queue=queue, attempt=delivery.attempt, exc_info=True)
            try:
                await self._reschedule(message, delivery, dead=permanent or delivery.is_last)
            except Exception:
                log.error("falha ao reagendar; devolvendo à fila", queue=queue, exc_info=True)
                await asyncio.sleep(1)
                await message.nack(requeue=True)
                return
        await message.ack()

    async def _reschedule(self, message: AbstractIncomingMessage, delivery: Delivery, dead: bool) -> None:
        channel = await self._publisher()
        copy = aio_pika.Message(
            message.body,
            content_type=message.content_type,
            delivery_mode=aio_pika.DeliveryMode.PERSISTENT,
            headers={ATTEMPTS_HEADER: delivery.attempt, "x-origin-queue": delivery.queue},
        )
        if dead:
            await channel.default_exchange.publish(copy, routing_key=DEAD_LETTER, timeout=10)
        else:
            exchange = await channel.get_exchange(retry_name(retry_delay(delivery.attempt)), ensure=False)
            await exchange.publish(copy, routing_key=delivery.queue, timeout=10)

    async def close(self) -> None:
        if self._connection is not None:
            await self._connection.close()
