"""Em que dias e horários um feriado fecha a agenda."""

from collections.abc import Iterable
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from src.db.models import Holiday


def falls_on(holiday: Holiday, day: date) -> bool:
    if holiday.date == day:
        return True
    return holiday.repeats_yearly and (holiday.date.month, holiday.date.day) == (day.month, day.day)


def closed_interval(holiday: Holiday, day: date, timezone: ZoneInfo) -> tuple[datetime, datetime]:
    start = datetime.combine(day, holiday.closed_from or time.min, timezone)
    if holiday.closed_until:
        return start, datetime.combine(day, holiday.closed_until, timezone)
    return start, datetime.combine(day + timedelta(days=1), time.min, timezone)


def affects(holiday: Holiday, starts_at: datetime, ends_at: datetime, timezone: ZoneInfo) -> bool:
    """O período fechado alcança esse agendamento?"""
    day = starts_at.astimezone(timezone).date()
    if not falls_on(holiday, day):
        return False
    start, end = closed_interval(holiday, day, timezone)
    return starts_at < end and start < ends_at


def describe(holiday: Holiday) -> str:
    start, end = holiday.closed_from, holiday.closed_until
    if start and end:
        period = f"fechado das {start:%H:%M} às {end:%H:%M}"
    elif start:
        period = f"fechado a partir das {start:%H:%M}"
    elif end:
        period = f"fechado até as {end:%H:%M}"
    else:
        period = "fechado"
    return f"{period} ({holiday.name})"


def upcoming(holidays: Iterable[Holiday], today: date, days: int = 60) -> list[tuple[date, Holiday]]:
    rows = list(holidays)
    window = (today + timedelta(days=offset) for offset in range(days))
    return [(day, holiday) for day in window for holiday in rows if falls_on(holiday, day)]
