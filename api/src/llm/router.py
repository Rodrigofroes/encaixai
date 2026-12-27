"""9router: chat (Claude) e transcrição, pela API compatível com OpenAI."""

from langchain_openai import ChatOpenAI
from openai import APIStatusError, AsyncOpenAI

from src.config import Settings

MAX_AUDIO_BYTES = 15 * 1024 * 1024
_EXTENSIONS = {"audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/aac": "aac", "audio/wav": "wav"}


def create_chat_model(settings: Settings, model: str = "", timeout: float = 90, max_retries: int = 2) -> ChatOpenAI:
    return ChatOpenAI(
        base_url=settings.llm_base_url, api_key=settings.llm_api_key, model=model or settings.llm_model,
        timeout=timeout, max_retries=max_retries, use_responses_api=False,
    )


class AudioRejected(Exception):
    """O áudio não pode ser transcrito; tentar de novo não resolve."""


class Transcriber:
    def __init__(self, settings: Settings):
        self._client = AsyncOpenAI(base_url=settings.llm_base_url, api_key=settings.llm_api_key, timeout=90, max_retries=2)
        self._model = settings.stt_model

    async def transcribe(self, audio: bytes, mimetype: str) -> str:
        if not self._model:
            raise AudioRejected("STT_MODEL não configurado")
        if not audio or len(audio) > MAX_AUDIO_BYTES:
            raise AudioRejected("áudio vazio ou grande demais")
        mime = mimetype.split(";")[0].strip() or "audio/ogg"
        try:
            result = await self._client.audio.transcriptions.create(
                model=self._model, file=(f"audio.{_EXTENSIONS.get(mime, 'ogg')}", audio, mime), language="pt"
            )
        except APIStatusError as error:
            if error.status_code in (400, 413, 415, 422):
                raise AudioRejected(f"recusado pelo provedor ({error.status_code})") from error
            raise
        text = (result.text or "").strip()
        if not text:
            raise AudioRejected("transcrição vazia")
        return text

    async def close(self) -> None:
        await self._client.close()
