"""Acompanha a instância do WhatsApp: quem a cria é a API, e o nome das filas traz o id dela."""

import asyncio
from collections.abc import Awaitable, Callable

from src.logs import get_logger
from src.messaging.evolution_go import EvolutionClient, EvolutionError, Instance

log = get_logger("instance")
CHECK_EVERY = 10  # segundos

Stop = Callable[[], Awaitable[None]]
Subscribe = Callable[[Instance], Awaitable[list[Stop]]]


class InstanceWatcher:
    def __init__(self, evolution: EvolutionClient, subscribe: Subscribe):
        """subscribe: começa a consumir as filas da instância e devolve como parar cada consumo."""
        self._evolution, self._subscribe = evolution, subscribe
        self._id: str | None = None
        self._stops: list[Stop] = []
        self._last_problem: str | None = None

    def _report(self, problem: str | None) -> None:
        """Avisa só quando muda: a consulta se repete a cada poucos segundos."""
        if problem and problem != self._last_problem:
            log.warning(problem)
        self._last_problem = problem

    async def check(self) -> None:
        try:
            instance = await self._evolution.find_instance()
        except EvolutionError as error:
            # Evolution fora do ar não quer dizer instância removida: as filas atuais continuam
            self._report(f"instância não consultada: {error}")
            return
        self._report(None if instance else "sem instância do WhatsApp: conecte o número pela API")
        if (instance.id if instance else None) == self._id:
            return
        while self._stops:
            await self._stops[-1]()
            self._stops.pop()
        self._id = None
        if instance:
            self._stops = await self._subscribe(instance)
            self._id = instance.id
            log.info("atendendo a instância", instance_id=instance.id)

    async def run(self) -> None:
        while True:
            try:
                await self.check()
            except Exception:
                log.error("falha ao acompanhar a instância", exc_info=True)
            await asyncio.sleep(CHECK_EVERY)
