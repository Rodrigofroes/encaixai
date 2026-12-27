"""Guardrails com o modelo real do 9router. Consome cota.

RUN_LIVE=1 uv run --env-file .env pytest tests/test_live_guardrails.py -s
"""

import asyncio
import os
import statistics
import time

import pytest

from src.agent.guardrails import CLASSIFIER_TIMEOUT, Guardrails, check_rules
from src.config import load_settings
from src.llm.router import create_chat_model
from tests.guardrail_cases import CASES, UNSEEN

pytestmark = pytest.mark.skipif(os.environ.get("RUN_LIVE") != "1", reason="defina RUN_LIVE=1")


@pytest.mark.parametrize("cases", [CASES, UNSEEN], ids=["conjunto", "novas"])
async def test_real_model(cases):
    settings = load_settings()
    guard = Guardrails(create_chat_model(settings, settings.guardrail_model, timeout=CLASSIFIER_TIMEOUT, max_retries=0))
    slots, times, wrong = asyncio.Semaphore(4), [], []

    async def judge(text, expected, has_request):
        async with slots:
            started = time.monotonic()
            verdict = await guard.check_input(text)
            if check_rules(text) is None:
                times.append(time.monotonic() - started)
        if verdict.category not in expected or (has_request is not None and verdict.has_request != has_request):
            wrong.append((text, verdict))

    await asyncio.gather(*(judge(*case) for case in cases))
    print(f"\nacertos {len(cases) - len(wrong)}/{len(cases)} | modelo: mediana {statistics.median(times):.1f}s, máximo {max(times):.1f}s")
    for text, verdict in wrong:
        print("ERRO", verdict, "|", text)
    normal = {text for text, expected, _ in cases if expected == {"ok"}}
    assert not [text for text, _ in wrong if text in normal], "mensagem normal barrada"
    assert len(wrong) <= len(cases) * 0.1
