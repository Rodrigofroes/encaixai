import { formatFull } from "@/lib/format";

interface NoticeInput {
  name: string | null;
  service: string;
  attendee?: string | null;
  startsAt: string;
  /** Só ao remarcar. */
  previous?: string;
  reason?: string;
}

/** Prévia do aviso. Quem escreve e envia é o worker: mudou aqui, mudar em `api/src/worker/notices.py`. */
export function noticeText({ name, service, attendee, startsAt, previous, reason }: NoticeInput): string {
  const first = name?.trim().split(/\s+/)[0];
  const hello = first ? `Olá, ${first}!` : "Olá!";
  const what = service + (attendee?.trim() ? ` (para ${attendee.trim()})` : "");
  const when = formatFull(startsAt);
  if (!previous) return `${hello} Seu horário de ${what} está marcado para ${when}. Se precisar mudar, responda aqui.`;
  const why = reason?.trim() ? ` Motivo: ${reason.trim().replace(/\s+/g, " ").replace(/[. ]+$/, "")}.` : "";
  return (
    `${hello} Precisamos mudar seu horário de ${what}: era ${formatFull(previous)}, e agora é ${when}.${why}` +
    " Se não puder nesse horário, responda aqui que encontramos outro."
  );
}
