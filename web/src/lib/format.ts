/** "Ana Maria Souza" → "AS". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return picked.map((word) => Array.from(word)[0].toLocaleUpperCase("pt-BR")).join("");
}

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** 3590 → "R$ 35,90". */
export function formatPrice(cents: number): string {
  return currency.format(cents / 100);
}

/** 3590 → "35,90", como a pessoa digita. */
export function priceInput(cents: number | null): string {
  return cents === null ? "" : `${Math.trunc(cents / 100)},${String(cents % 100).padStart(2, "0")}`;
}

/** "35,90" → 3590, só com inteiros. Vazio → `null`; texto inválido → `undefined`. */
export function parsePrice(text: string): number | null | undefined {
  const clean = text.replace(/R\$|\s/g, "");
  if (!clean) return null;
  const match = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(clean) ?? /^(\d+)\.(\d{1,2})$/.exec(clean);
  if (!match) return undefined;
  return Number(match[1].replaceAll(".", "")) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

/** 4300 → "4,2 KB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
  return `${(bytes / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} KB`;
}

/** "5511900000001" → "(11) 90000-0001". Fora do Brasil, só com o "+". */
export function formatPhone(phone: string): string {
  const match = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(phone);
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : `+${phone}`;
}

/** O mesmo `GOOGLE_CALENDAR_TIMEZONE` da API: a hora é a da empresa, não a do computador de quem olha. */
const timeZone = "America/Sao_Paulo";

const clock = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone });
const dayMonth = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone });
const fullDay = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone });
const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone });

const isoDay = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone });

/** "2026-12-24": o dia na empresa. */
export const toDay = (date: Date) => isoDay.format(date);

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1);

export const formatTime = (iso: string) => clock.format(new Date(iso));
export const formatDate = (iso: string) => fullDay.format(new Date(iso));
export const formatDateTime = (iso: string) => `${formatDate(iso)} às ${formatTime(iso)}`;

/** "Sábado, 26/12 às 09:30". */
export function formatAppointment(iso: string): string {
  const date = new Date(iso);
  return `${capitalize(weekday.format(date))}, ${dayMonth.format(date)} às ${clock.format(date)}`;
}

/** "sexta, 01/01/2027 às 09:00", como nas mensagens ao cliente. */
export function formatFull(iso: string): string {
  const name = weekday.format(new Date(iso)).replace("-feira", "");
  return `${name}, ${formatDateTime(iso)}`;
}

// Dias em texto não têm hora nem fuso: a conta é toda em UTC
const utcDay = (day: string) => new Date(`${day}T00:00:00Z`);
const longDay = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const dayAndMonth = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", timeZone: "UTC" });

/** "Quinta-feira, 24 de dezembro". */
export const formatLongDay = (day: string) => capitalize(longDay.format(utcDay(day)));

/** "21 a 27 de dezembro de 2026" ou "28 de dezembro a 3 de janeiro de 2027". */
export function formatPeriod(from: string, to: string): string {
  const start = from.slice(0, 7) === to.slice(0, 7) ? String(Number(from.slice(8))) : dayAndMonth.format(utcDay(from));
  return `${start} a ${dayAndMonth.format(utcDay(to))} de ${to.slice(0, 4)}`;
}

/** "Hoje", "Ontem", "20/12" ou "20/12/2025". */
export function formatDay(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const day = toDay(date);
  const today = toDay(now);
  if (day === today) return "Hoje";
  // O Brasil não tem horário de verão: 24 horas atrás é sempre o dia anterior
  if (day === toDay(new Date(now.getTime() - 86_400_000))) return "Ontem";
  return day.slice(0, 4) === today.slice(0, 4) ? dayMonth.format(date) : fullDay.format(date);
}

/** "Hoje, 09:12". */
export const formatMoment = (iso: string) => `${formatDay(iso)}, ${formatTime(iso)}`;

export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Sem nome no WhatsApp, vale o telefone. */
export const contactName = ({ name, phone }: { name: string | null; phone: string }) => name || formatPhone(phone);
