import type { Holiday } from "@/types/entities/holidayEntity";

// Datas de feriado são só ano, mês e dia: `new Date("2026-12-24")` seria meia-noite em Londres, 23/12 no Brasil

/** O mesmo critério da API. */
export function fallsOn(holiday: Holiday, day: string): boolean {
  return holiday.date === day || (holiday.repeats_yearly && holiday.date.slice(5) === day.slice(5));
}

/** Próxima vez que o feriado acontece, ou `null` se já passou. */
export function nextDay(holiday: Holiday, today: string): string | null {
  if (!holiday.repeats_yearly) return holiday.date >= today ? holiday.date : null;
  const monthDay = holiday.date.slice(5);
  let year = Number(today.slice(0, 4));
  if (monthDay < today.slice(5)) year++;
  // 29 de fevereiro só existe em ano bissexto
  while (monthDay === "02-29" && new Date(year, 1, 29).getMonth() !== 1) year++;
  return `${year}-${monthDay}`;
}

export function describePeriod({ closed_from, closed_until }: Pick<Holiday, "closed_from" | "closed_until">): string {
  if (closed_from && closed_until) return `Fecha das ${closed_from} às ${closed_until}`;
  if (closed_from) return `Fecha às ${closed_from}`;
  if (closed_until) return `Abre às ${closed_until}`;
  return "Dia inteiro";
}

/** Do mais próximo ao mais distante; os que já passaram, no fim. */
export function sortByNext(holidays: Holiday[], today: string) {
  return holidays
    .map((holiday) => ({ holiday, next: nextDay(holiday, today) }))
    .sort((a, b) => (a.next ?? `9${a.holiday.date}`).localeCompare(b.next ?? `9${b.holiday.date}`));
}

/** Semanas do mês, de domingo a sábado; `null` fora do mês. */
export function monthWeeks(year: number, month: number): (string | null)[][] {
  const first = new Date(year, month, 1);
  const prefix = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, "0")}`;
  const days: (string | null)[] = Array.from({ length: first.getDay() }, () => null);
  for (let day = 1; new Date(year, month, day).getMonth() === first.getMonth(); day++) {
    days.push(`${prefix}-${String(day).padStart(2, "0")}`);
  }
  while (days.length % 7) days.push(null);
  return Array.from({ length: days.length / 7 }, (_, week) => days.slice(week * 7, week * 7 + 7));
}
