import { expect, test } from "vitest";
import { closedSpans, nextOpenDay, openSpans, visibleRange, weekOf } from "@/lib/agenda";
import { noticeText } from "@/lib/notice";
import type { Appointment } from "@/types/entities/appointmentEntity";
import { changes } from "@/lib/forms";
import { formatAppointment, formatDay, formatFull, formatLongDay, formatPeriod, formatPhone, formatPrice, parsePrice, priceInput, toDay } from "@/lib/format";
import { describePeriod, fallsOn, monthWeeks, nextDay } from "@/lib/holidays";
import { mergeNewest, mergeOlder } from "@/lib/messages";
import { businessDaySchema } from "@/lib/validations/businessHours";
import { documentProblem } from "@/lib/validations/document";
import { connectionSchema } from "@/lib/validations/whatsapp";
import type { ConversationMessage } from "@/types/entities/conversationEntity";
import type { Holiday } from "@/types/entities/holidayEntity";

test.each([
  ["35,90", 3590], ["R$ 35,90", 3590], ["35", 3500], ["35,9", 3590], ["35.90", 3590], ["1.234,56", 123456],
  ["1.234", 123400], ["0,29", 29], ["19,99", 1999], ["", null], ["  ", null],
  ["abc", undefined], ["-5", undefined], ["35,901", undefined], ["1.23.4", undefined],
])("preço %j vira %j centavos", (text, cents) => expect(parsePrice(text)).toBe(cents));

test("todo preço volta igual depois de editar", () => {
  for (let cents = 0; cents <= 20_000; cents++) expect(parsePrice(priceInput(cents))).toBe(cents);
  expect(formatPrice(3590).replace(/\s/g, " ")).toBe("R$ 35,90");
  expect(priceInput(null)).toBe("");
});

test("PATCH leva só o que mudou, inclusive o que ficou vazio", () => {
  expect(changes({ a: 1, b: "x", c: "y" }, { a: 1, b: "z", c: null as unknown as string })).toEqual({ b: "z", c: null });
});

test("telefone do Brasil e de fora", () => {
  expect(formatPhone("5511900000001")).toBe("(11) 90000-0001");
  expect(formatPhone("351910000000")).toBe("+351910000000");
});

const problems = (...intervals: [string, string][]) => {
  const result = businessDaySchema.safeParse({ intervals: intervals.map(([opens_at, closes_at]) => ({ opens_at, closes_at })) });
  return result.success ? [] : result.error.issues.map(({ path }) => path.join("."));
};

test("faixas: ordem, sobreposição e encostadas", () => {
  expect(problems()).toEqual([]);
  expect(problems(["14:00", "18:00"], ["09:00", "12:00"])).toEqual([]);
  expect(problems(["09:00", "12:00"], ["12:00", "18:00"])).toEqual([]);
  expect(problems(["12:00", "09:00"])).toEqual(["intervals.0.closes_at"]);
  expect(problems(["09:00", "09:00"])).toEqual(["intervals.0.closes_at"]);
  expect(problems(["11:00", "13:00"], ["09:00", "12:00"])).toEqual(["intervals.0.opens_at"]);
  // A última está dentro da primeira, e não da anterior
  expect(problems(["08:00", "18:00"], ["09:00", "10:00"], ["11:00", "12:00"])).toEqual(["intervals.1.opens_at", "intervals.2.opens_at"]);
  expect(problems(["", "10:00"])).toEqual(["intervals.0.opens_at"]);
});

const holiday = (date: string, extra: Partial<Holiday> = {}): Holiday => ({
  id: date, date, name: date, repeats_yearly: false, closed_from: null, closed_until: null, affected_appointments: 0, ...extra,
});

test("feriados: próxima data, repetição e 29 de fevereiro", () => {
  const today = "2026-12-23";
  expect(nextDay(holiday("2026-12-23"), today)).toBe("2026-12-23");
  expect(nextDay(holiday("2026-12-22"), today)).toBeNull();
  expect(nextDay(holiday("2020-01-01", { repeats_yearly: true }), today)).toBe("2027-01-01");
  expect(nextDay(holiday("2024-02-29", { repeats_yearly: true }), today)).toBe("2028-02-29");
  expect(fallsOn(holiday("2020-12-25", { repeats_yearly: true }), "2026-12-25")).toBe(true);
  expect(fallsOn(holiday("2020-12-25"), "2026-12-25")).toBe(false);
  expect(monthWeeks(2026, 11)[0]).toEqual([null, null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
  expect(monthWeeks(2026, 12).flat().filter(Boolean)).toHaveLength(31);
});

test("as quatro formas de fechamento em texto", () => {
  const text = (closed_from: string | null, closed_until: string | null) => describePeriod({ closed_from, closed_until });
  expect([text(null, null), text("12:00", null), text(null, "14:00"), text("09:00", "12:00")]).toEqual([
    "Dia inteiro", "Fecha às 12:00", "Abre às 14:00", "Fecha das 09:00 às 12:00",
  ]);
});

test("arquivo recusado antes do envio", () => {
  const file = (name: string, size = 10) => new File(["a".repeat(size)], name);
  expect(documentProblem(file("empresa.md"))).toBeNull();
  expect(documentProblem(file("Empresa.MD"))).toBeNull();
  expect(documentProblem(file("grande.md", 512 * 1024))).toBeNull();
  expect(documentProblem(file("grande.md", 512 * 1024 + 1))).toMatch("512 KB");
  expect(documentProblem(file("empresa.pdf"))).toMatch(".md");
  expect(documentProblem(file("preços novos.md"))).toMatch("Renomeie");
  expect(documentProblem(file("vazio.md", 0))).toMatch("vazio");
});

test("número do WhatsApp ganha o 55 só quando falta", () => {
  const phone = (text: string) => connectionSchema.safeParse({ phone: text }).data?.phone;
  expect(phone("(11) 90000-0001")).toBe("5511900000001");
  expect(phone("+55 (11) 90000-0001")).toBe("5511900000001");
  expect(phone("+351 910 000 00")).toBe("35191000000");
  expect(phone("90000-0001")).toBeUndefined();
});

const list = (...ids: number[]) => ids.map((id) => ({ id: String(id) }) as ConversationMessage);

test("mensagens: junta sem repetir e percebe buraco", () => {
  expect(mergeNewest([], list(3, 2, 1))).toEqual(list(1, 2, 3));
  expect(mergeNewest(list(1, 2, 3), list(4, 3, 2))).toEqual(list(1, 2, 3, 4));
  expect(mergeNewest(list(1, 2, 3), list(9, 8, 7))).toBeNull();
  expect(mergeOlder(list(3, 4), list(3, 2, 1))).toEqual(list(1, 2, 3, 4));
});

test("horas e dias são os de Brasília em qualquer computador", () => {
  expect(formatAppointment("2026-12-26T12:30:00+00:00")).toBe("Sábado, 26/12 às 09:30");
  // 23:30 do dia 23 em Brasília já é dia 24 em Londres
  const now = new Date("2026-12-24T02:30:00Z");
  expect(toDay(now)).toBe("2026-12-23");
  expect(["2026-12-23T12:00:00Z", "2026-12-23T02:00:00Z", "2026-12-01T12:00:00Z", "2025-12-01T12:00:00Z"].map((iso) => formatDay(iso, now))).toEqual(["Hoje", "Ontem", "01/12", "01/12/2025"]);
});

const appointment = (starts_at: string, ends_at: string): Appointment => ({
  id: starts_at, status: "scheduled", sync_status: "synced", starts_at, ends_at, attendee_name: null, notice: null,
  contact: { id: "c", name: "Ana", phone: "5511900000001" }, service: { id: "s", name: "Corte" },
});

test("agenda: semana, dias e textos", () => {
  expect(weekOf("2027-01-01")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
  expect(weekOf("2027-01-03")[0]).toBe("2026-12-28");
  expect([formatPeriod("2026-12-21", "2026-12-27"), formatPeriod("2026-12-28", "2027-01-03")]).toEqual([
    "21 a 27 de dezembro de 2026", "28 de dezembro a 3 de janeiro de 2027",
  ]);
  expect(formatLongDay("2026-12-24")).toBe("Quinta-feira, 24 de dezembro");
  expect(formatFull("2027-01-01T12:00:00Z")).toBe("sexta, 01/01/2027 às 09:00");
});

test("agenda: aberto, fechado e feriado de parte do dia", () => {
  const hours = [{ weekday: 5, name: "", intervals: [{ opens_at: "09:00", closes_at: "12:00" }, { opens_at: "14:00", closes_at: "18:00" }] }];
  const holiday = { id: "h", date: "2027-01-01", name: "Folga", repeats_yearly: false, closed_from: "16:00", closed_until: null, affected_appointments: 0 };
  const open = openSpans("2027-01-01", hours, [holiday]);
  expect(open).toEqual([{ start: 540, end: 720 }, { start: 840, end: 960 }]);
  expect(closedSpans(open, { start: 540, end: 1080 })).toEqual([{ start: 720, end: 840 }, { start: 960, end: 1080 }]);
  expect(openSpans("2027-01-01", hours, [{ ...holiday, closed_from: null }])).toEqual([]);
  expect(nextOpenDay("2027-01-01", hours, [])).toBe("2027-01-08");
  // Marcado fora do expediente: a grade cresce para mostrar. 10:30 e 23:00 UTC = 07:30 e 20:00
  expect(visibleRange(hours, [appointment("2027-01-01T10:30:00Z", "2027-01-01T23:00:00Z")])).toEqual({ start: 420, end: 1200 });
});

test("aviso ao cliente igual ao que o worker envia", () => {
  const base = { name: "Ana Costa", service: "Corte", startsAt: "2027-01-02T13:00:00Z" };
  expect(noticeText({ ...base, previous: "2027-01-01T12:00:00Z", reason: "Ano novo. " })).toBe(
    "Olá, Ana! Precisamos mudar seu horário de Corte: era sexta, 01/01/2027 às 09:00, e agora é sábado, 02/01/2027 às 10:00. Motivo: Ano novo. Se não puder nesse horário, responda aqui que encontramos outro.",
  );
  expect(noticeText({ ...base, name: null, attendee: "Lucas" })).toBe(
    "Olá! Seu horário de Corte (para Lucas) está marcado para sábado, 02/01/2027 às 10:00. Se precisar mudar, responda aqui.",
  );
});
