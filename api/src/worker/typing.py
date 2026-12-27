"""Mostra "digitando..." e espera um tempo de pessoa antes de enviar."""

import asyncio
import time
from contextlib import asynccontextmanager

from src.logs import get_logger
from src.messaging.evolution_go import EvolutionClient

log = get_logger("typing")
REFRESH_EVERY = 8  # segundos: o WhatsApp apaga o aviso sozinho pouco depois disso
LONG_TEXT = 300  # letras a partir das quais vale o tempo máximo


class Typing:
    def __init__(self, evolution: EvolutionClient, minimum: float, maximum: float, sleep=asyncio.sleep, clock=time.monotonic):
        self._evolution, self._minimum, self._maximum = evolution, minimum, maximum
        self._sleep, self._clock = sleep, clock

    def duration(self, text: str) -> float:
        return self._minimum + (self._maximum - self._minimum) * min(len(text) / LONG_TEXT, 1)

    async def _keep(self, number: str) -> None:
        while True:
            try:
                await self._evolution.set_presence(number)
            except Exception as error:  # cosmético: não pode impedir a resposta
                log.warning("presença não enviada", error=str(error))
            await asyncio.sleep(REFRESH_EVERY)

    @asynccontextmanager
    async def show(self, number: str):
        """Mantém o aviso até sair do bloco. Entrega a hora em que começou, para pace."""
        task = asyncio.create_task(self._keep(number))
        try:
            yield self._clock()
        finally:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

    async def pace(self, text: str, since: float) -> None:
        """Completa o tempo de digitação do texto, descontando o que já passou."""
        await self._sleep(max(0, self.duration(text) - (self._clock() - since)))
