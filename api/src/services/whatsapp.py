"""Conexão do número do WhatsApp. O QR Code e o código valem como senha: nunca vão para o log."""

import asyncio
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from src.errors import Conflict, Unavailable
from src.logs import get_logger
from src.messaging.evolution_go import EvolutionClient, EvolutionError, EvolutionRejected, InstanceMissing
from src.services.reader import Reader

log = get_logger("whatsapp_connection")
DISCONNECTED, WAITING, CONNECTED = "disconnected", "waiting", "connected"
CONNECT_TRIES, QR_TRIES = 10, 8
VALIDITY = timedelta(minutes=2)


@dataclass(frozen=True)
class Connection:
    status: str
    name: str | None = None
    qr_code: str | None = None
    pairing_code: str | None = None
    expires_at: datetime | None = None


@dataclass
class Pending:
    """Pedido de conexão em aberto. Fica só na memória."""

    phone: str | None
    expires_at: datetime
    session: str  # sessão da Evolution a que o QR Code e o código pertencem
    qr_code: str | None
    pairing_code: str | None = None


def parse_connection(data: dict) -> str | None:
    reader = Reader(data, ("phone",))
    phone = reader.phone("phone", required=False)
    reader.finish()
    return phone


class WhatsAppService:
    def __init__(self, evolution: EvolutionClient, configured: bool, wait: float = 0.5):
        self._evolution, self._configured, self._wait = evolution, configured, wait
        self._lock = asyncio.Lock()  # duas conexões ao mesmo tempo abririam duas sessões na Evolution
        self._pending: Pending | None = None

    async def _call(self, action, *args):
        if not self._configured:
            raise Unavailable("Falta EVOLUTION_GLOBAL_API_KEY no .env")
        try:
            return await action(*args)
        except EvolutionError as error:
            log.warning("Evolution indisponível", error=str(error))
            raise Unavailable("O serviço do WhatsApp não respondeu. Tente de novo em instantes") from error

    async def _status(self) -> dict:
        try:
            return await self._evolution.status()
        except InstanceMissing:  # sem instância não há conexão; ela nasce no primeiro pedido para conectar
            self._pending = None
            return {}

    async def _state(self) -> tuple[bool, bool, str | None]:
        data = (await self._call(self._status)).get("data") or {}
        return bool(data.get("Connected")), bool(data.get("LoggedIn")), data.get("Name") or None

    async def _qr(self) -> tuple[str, str] | None:
        """(sessão, imagem). Só chamar com conexão aberta e sem login: fora disso a Evolution inicia outra sessão."""
        try:
            data = (await self._evolution.qr()).get("data") or {}
        except EvolutionRejected:  # ainda não gerado, ou o ciclo acabou
            return None
        except EvolutionError as error:
            log.warning("QR Code não obtido", error=str(error))
            return None
        # O conteúdo é "referência,chaves": a referência muda a cada QR Code, as chaves só com a sessão
        image, session = data.get("qrcode"), (data.get("code") or "").partition(",")[2]
        return (session, image) if image else None

    async def current(self) -> Connection:
        online, logged, name = await self._state()
        if online and logged:
            self._pending = None
            return Connection(CONNECTED, name)
        if self._lock.locked():
            return Connection(WAITING)
        # A Evolution pode seguir gerando QR Codes sozinha; sem um pedido em aberto, não interessa
        if self._pending is None or datetime.now(UTC) >= self._pending.expires_at:
            self._pending = None
            return Connection(DISCONNECTED)
        async with self._lock:
            pending = self._pending
            found = await self._qr() if online else None
            if found and found[0] != pending.session:
                # A Evolution trocou de sessão no meio da espera: o código anterior deixou de valer
                pending.session = found[0]
                pending.pairing_code = await self._pair(pending.phone) if pending.phone else None
            pending.qr_code = found[1] if found else None
            return self._waiting(pending)

    @staticmethod
    def _waiting(pending: Pending) -> Connection:
        return Connection(
            WAITING, qr_code=pending.qr_code, pairing_code=pending.pairing_code, expires_at=pending.expires_at
        )

    async def connect(self, data: dict) -> Connection:
        """Um ciclo de QR Codes em andamento é aproveitado, nunca interrompido: na Evolution 0.7.3 o ciclo
        interrompido continua gravando QR Codes inválidos e, no fim, derruba a sessão nova."""
        phone = parse_connection(data)
        if self._lock.locked():
            raise Conflict("Já há uma conexão sendo iniciada")
        async with self._lock:
            self._pending = None
            online, logged, _ = await self._state()
            if not (online and logged):
                await self._call(self._evolution.ensure_instance)
                # Também garante a entrega no RabbitMQ e os eventos, sem depender do painel da Evolution
                await self._call(self._evolution.connect)
                online, logged = await self._wait_online()
            found = await self._first_qr() if online and not logged else None
            if not found and not logged:
                # Ciclo encerrado: a Evolution mantém a sessão parada, e o connect não a recupera
                await self._call(self._evolution.reconnect)
                online, logged = await self._wait_online()
                found = await self._first_qr() if online and not logged else None
            if logged:
                raise Conflict("O WhatsApp já está conectado")
            if not found:
                raise Unavailable("O WhatsApp não gerou o QR Code. Tente de novo em instantes")
            self._pending = Pending(phone, datetime.now(UTC) + VALIDITY, *found)
            if phone:
                self._pending.pairing_code = await self._pair(phone)
            log.info("aguardando leitura do QR Code ou do código", pairing_code_ready=bool(self._pending.pairing_code))
            return self._waiting(self._pending)

    async def _wait_online(self) -> tuple[bool, bool]:
        for _ in range(CONNECT_TRIES):
            online, logged, _name = await self._state()
            if online:
                return online, logged
            await asyncio.sleep(self._wait)
        return False, False

    async def _first_qr(self) -> tuple[str, str] | None:
        """Espera a mesma resposta duas vezes: logo após iniciar, ainda pode vir o QR Code da sessão anterior."""
        last = None
        for _ in range(QR_TRIES):
            found = await self._qr()
            if found and found == last:
                return found
            last = found
            await asyncio.sleep(self._wait)
        return last

    async def _pair(self, phone: str) -> str | None:
        """Sem o código, o QR Code continua valendo."""
        try:
            data = (await self._evolution.pair(phone)).get("data") or {}
        except EvolutionError as error:
            log.warning("código de conexão não gerado", error=str(error))
            return None
        return data.get("PairingCode") or None

    async def disconnect(self) -> None:
        async with self._lock:
            self._pending = None
            online, logged, _ = await self._state()
            if online and logged:  # fora disso, o logout abriria uma sessão ou interromperia um ciclo
                await self._call(self._evolution.logout)
                log.info("WhatsApp desconectado pela API")
            elif logged:
                raise Unavailable("O WhatsApp está reconectando. Tente de novo em instantes")
