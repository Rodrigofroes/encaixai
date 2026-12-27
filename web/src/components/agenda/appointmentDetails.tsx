"use client";

import { CalendarClockIcon, MessageCircleIcon } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useAppointment } from "@/hooks/useAppointment";
import { contactName, formatAppointment, formatMoment, formatPhone, formatTime } from "@/lib/format";
import {
  canReschedule,
  NOTICE_LABEL,
  type Appointment,
  type AppointmentNotice,
  type NoticeStatus,
} from "@/types/entities/appointmentEntity";

export const SYNC_BADGE = {
  synced: { variant: "highlight", label: "No Google Agenda" },
  pending: { variant: "warning", label: "Sincronizando" },
  failed: { variant: "destructive", label: "Falhou: nova tentativa automática" },
} as const;

const NOTICE_VARIANT = {
  pending: "warning",
  sent: "success",
  failed: "destructive",
  skipped: "secondary",
  superseded: "secondary",
} as const satisfies Record<NoticeStatus, string>;

function HistoryItem({ notice }: { notice: AppointmentNotice }) {
  return (
    <li className="flex flex-col gap-0.5">
      <span className="font-medium">
        {notice.previous_starts_at
          ? `De ${formatAppointment(notice.previous_starts_at)} para ${formatAppointment(notice.starts_at)}`
          : `Marcado para ${formatAppointment(notice.starts_at)}`}
      </span>
      {notice.reason && <span className="wrap-anywhere">Motivo: {notice.reason}</span>}
      <span className="text-sm text-muted-foreground">
        {[notice.created_by ?? "Usuário removido", formatMoment(notice.created_at), NOTICE_LABEL[notice.status]].join(" · ")}
      </span>
    </li>
  );
}

/** Abre com o que a agenda já sabe e completa com o histórico. */
export function AppointmentDetails({ initial, onReschedule }: { initial: Appointment; onReschedule: (item: Appointment) => void }) {
  const { appointment, error, retry } = useAppointment(initial.id);
  const item = appointment ?? initial;
  const sync = SYNC_BADGE[item.sync_status];
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <DialogHeader>
        <DialogTitle>{contactName(item.contact)}</DialogTitle>
        <DialogDescription>{formatPhone(item.contact.phone)}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1 rounded-xl bg-secondary px-5 py-4">
        <p className="text-lg font-semibold">
          {formatAppointment(item.starts_at)} – {formatTime(item.ends_at)}
        </p>
        <p className="wrap-anywhere text-muted-foreground">
          {item.service.name}
          {item.attendee_name && ` · para ${item.attendee_name}`}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {item.status === "cancelled" ? (
          <Badge variant="secondary" dot>
            Cancelado
          </Badge>
        ) : (
          <Badge variant={sync.variant} dot>
            {sync.label}
          </Badge>
        )}
        {item.notice && (
          <Badge variant={NOTICE_VARIANT[item.notice.status]} dot>
            {NOTICE_LABEL[item.notice.status]}
          </Badge>
        )}
      </div>
      {!appointment ? (
        error ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 text-destructive">
            {error}
            <Button variant="secondary" size="sm" onClick={retry}>
              Tentar de novo
            </Button>
          </div>
        ) : (
          <Skeleton className="h-16 rounded-xl" />
        )
      ) : (
        <section className="flex flex-col gap-3">
          <h3 className="font-semibold">Mudanças pela equipe</h3>
          {appointment.history.length ? (
            <ul className="flex flex-col gap-4">
              {appointment.history.map((notice) => (
                <HistoryItem key={notice.created_at} notice={notice} />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">Nenhuma. O cliente marcou pelo WhatsApp.</p>
          )}
        </section>
      )}
      <DialogFooter>
        <Button variant="secondary" nativeButton={false} render={<Link href={`/conversas?conversa=${item.contact.id}`} />}>
          <MessageCircleIcon data-icon="inline-start" />
          Abrir conversa
        </Button>
        {canReschedule(item) && (
          <Button onClick={() => onReschedule(item)}>
            <CalendarClockIcon data-icon="inline-start" />
            Remarcar
          </Button>
        )}
      </DialogFooter>
    </div>
  );
}
