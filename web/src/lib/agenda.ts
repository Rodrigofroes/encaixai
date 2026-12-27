import { fallsOn } from "@/lib/holidays";
import { formatTime, toDay } from "@/lib/format";
import type { Appointment } from "@/types/entities/appointmentEntity";
import type { BusinessDay } from "@/types/entities/businessHoursEntity";
import type { Holiday } from "@/types/entities/holidayEntity";

// Dias são texto "2026-12-24"; a conta usa UTC para não depender do fuso do computador

export function addDays(day: string, count: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** 0 = domingo, como na API. */
export const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** De segunda a domingo. */
export function weekOf(day: string): string[] {
  const monday = addDays(day, -((weekdayOf(day) + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

const DAY_END = 24 * 60;
/** "09:30" → 570. */
export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const minutesOf = (iso: string) => toMinutes(formatTime(iso));

export interface Span {
  start: number;
  end: number;
}

/** Os períodos abertos do dia, já sem os feriados. */
export function openSpans(day: string, hours: BusinessDay[], holidays: Holiday[]): Span[] {
  let spans = (hours.find(({ weekday }) => weekday === weekdayOf(day))?.intervals ?? []).map((interval) => ({
    start: toMinutes(interval.opens_at),
    end: toMinutes(interval.closes_at),
  }));
  for (const holiday of holidays.filter((item) => fallsOn(item, day))) {
    const start = holiday.closed_from ? toMinutes(holiday.closed_from) : 0;
    const end = holiday.closed_until ? toMinutes(holiday.closed_until) : DAY_END;
    spans = spans
      .flatMap((span) => [
        { start: span.start, end: Math.min(span.end, start) },
        { start: Math.max(span.start, end), end: span.end },
      ])
      .filter((span) => span.end > span.start);
  }
  return spans;
}

/** O que está fechado dentro da faixa mostrada. */
export function closedSpans(open: Span[], { start, end }: Span): Span[] {
  const result: Span[] = [];
  let from = start;
  for (const span of open) {
    if (span.start > from) result.push({ start: from, end: Math.min(span.start, end) });
    from = Math.max(from, span.end);
  }
  if (from < end) result.push({ start: from, end });
  return result;
}

/** Horas cheias que cabem o expediente e tudo o que está marcado. */
export function visibleRange(hours: BusinessDay[], appointments: Appointment[]): Span {
  const starts = hours.flatMap(({ intervals }) => intervals.map((interval) => toMinutes(interval.opens_at)));
  const ends = hours.flatMap(({ intervals }) => intervals.map((interval) => toMinutes(interval.closes_at)));
  for (const { starts_at, ends_at } of appointments) {
    const start = minutesOf(starts_at);
    starts.push(start);
    ends.push(minutesOf(ends_at) > start ? minutesOf(ends_at) : DAY_END);
  }
  if (!starts.length) return { start: 9 * 60, end: 18 * 60 };
  return { start: Math.floor(Math.min(...starts) / 60) * 60, end: Math.ceil(Math.max(...ends) / 60) * 60 };
}

export const onDay = (appointments: Appointment[], day: string) =>
  appointments.filter(({ starts_at }) => toDay(new Date(starts_at)) === day);

/** Primeiro dia aberto depois de `day`, em até dois meses. */
export function nextOpenDay(day: string, hours: BusinessDay[], holidays: Holiday[]): string {
  for (let count = 1; count <= 60; count++) {
    const next = addDays(day, count);
    if (openSpans(next, hours, holidays).length) return next;
  }
  return addDays(day, 1);
}
