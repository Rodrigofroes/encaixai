/** `pending`: ainda não saiu. `skipped`: número fora da lista do agente. `superseded`: trocado por uma mudança mais nova. */
export type NoticeStatus = "pending" | "sent" | "failed" | "skipped" | "superseded";

/** O que a equipe marcou ou mudou pelo painel, e o aviso ao cliente. */
export interface AppointmentNotice {
  kind: "created" | "rescheduled";
  status: NoticeStatus;
  reason: string | null;
  created_by: string | null;
  previous_starts_at: string | null;
  starts_at: string;
  created_at: string;
}

export const NOTICE_LABEL: Record<NoticeStatus, string> = {
  pending: "Avisando o cliente",
  sent: "Cliente avisado",
  failed: "Aviso recusado pelo WhatsApp",
  skipped: "Não avisado: número fora da lista",
  superseded: "Trocado por outra mudança",
};

export type SyncStatus = "pending" | "synced" | "failed";

export interface Appointment {
  id: string;
  status: "scheduled" | "cancelled" | "completed";
  sync_status: SyncStatus;
  starts_at: string;
  ends_at: string;
  /** Quando o horário é para outra pessoa. */
  attendee_name: string | null;
  contact: { id: string; name: string | null; phone: string };
  service: { id: string; name: string };
  /** O último aviso; `null` quando foi o próprio cliente que marcou. */
  notice: AppointmentNotice | null;
}

export interface AppointmentDetail extends Appointment {
  created_at: string;
  /** Do mais novo para o mais antigo. */
  history: AppointmentNotice[];
}

/** Ainda falta o Google confirmar ou o aviso sair. */
export const isSettling = ({ sync_status, notice }: Appointment) =>
  sync_status !== "synced" || notice?.status === "pending";

export const canReschedule = ({ status, starts_at }: Appointment, now = new Date()) =>
  status === "scheduled" && new Date(starts_at) > now;
