import asyncio

import pytest

from src.worker import typing
from src.worker.typing import Typing


class Presence:
    def __init__(self, fails=False):
        self.sent, self.fails = 0, fails

    async def set_presence(self, _number):
        self.sent += 1
        if self.fails:
            raise ConnectionError("fora")


async def test_waits_by_size_and_discounts_the_model_time():
    now, waited = [100.0], []

    async def sleep(seconds):
        waited.append(seconds)

    pace = Typing(Presence(), 5, 15, sleep, lambda: now[0])
    async with pace.show("55") as since:
        assert since == 100
        await pace.pace("oi", since)
        await pace.pace("a" * 150, since)
        now[0] = 104
        await pace.pace("a" * 900, since)
        now[0] = 160
        await pace.pace("a" * 900, since)
    assert waited == [pytest.approx(5.07, abs=0.01), 10, 11, 0]


@pytest.mark.parametrize("fails", [False, True])
async def test_keeps_typing_until_the_end_even_with_errors(monkeypatch, fails):
    monkeypatch.setattr(typing, "REFRESH_EVERY", 0.01)
    presence = Presence(fails)
    async with Typing(presence, 0, 0).show("55"):
        await asyncio.sleep(0.05)
    sent = presence.sent
    assert sent >= 2
    await asyncio.sleep(0.03)
    assert presence.sent == sent
