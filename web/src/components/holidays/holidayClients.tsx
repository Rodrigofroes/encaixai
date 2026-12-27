"use client";

import { CircleCheckIcon } from "lucide-react";
import { useState } from "react";
import { NoticePreview } from "@/components/agenda/noticePreview";
import { SlotField } from "@/components/agenda/slotField";
import { TextareaField } from "@/components/shared/fields";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useHolidayAppointments } from "@/hooks/useAppointment";
import { contactName, formatAppointment, plural } from "@/lib/format";
import { noticeText } from "@/lib/notice";
import type { Holiday } from "@/types/entities/holidayEntity";

/** Quem está marcado no feriado, cada um com seu novo horário e um motivo só. */
export function HolidayClients({ holiday, onChanged }: { holiday: Holiday; onChanged: () => void }) {
  const { rows, error, retry, moveOf, setMove, reschedule, saving, moved, attempt } = useHolidayAppointments(holiday);
  const [reason, setReason] = useState(holiday.name);
  const [missing, setMissing] = useState(false);
  const ready = rows?.map(({ item }) => item).filter(({ id }) => moveOf(id).starts_at) ?? [];
  const busy = saving.length > 0;

  const send = async (ids: string[]) => {
    setMissing(!reason.trim());
    if (!reason.trim()) return;
    await reschedule(ids, reason.trim());
    onChanged();
  };

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <DialogHeader>
        <DialogTitle>Clientes marcados: {holiday.name}</DialogTitle>
        <DialogDescription>Escolha o novo horário. O cliente é avisado pelo WhatsApp.</DialogDescription>
      </DialogHeader>

      {!rows ? (
        error ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 text-destructive">
            {error}
            <Button variant="secondary" size="sm" onClick={retry}>
              Tentar de novo
            </Button>
          </div>
        ) : (
          <div role="status" className="flex flex-col gap-3">
            <span className="sr-only">Carregando</span>
            <Skeleton aria-hidden className="h-40 rounded-xl" />
          </div>
        )
      ) : !rows.length ? (
        <p role="status" className="flex items-center gap-3 rounded-xl bg-success-soft px-5 py-4 text-success">
          <CircleCheckIcon aria-hidden className="size-5 shrink-0" />
          {moved ? "Todos foram remarcados." : "Nenhum cliente marcado nesse período."}
        </p>
      ) : (
        <>
          <TextareaField
            label="Motivo, para todos"
            maxLength={200}
            className="min-h-20"
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              setMissing(false);
            }}
            error={missing ? { message: "Diga o motivo: ele vai na mensagem" } : undefined}
          />
          <ul className="flex flex-col gap-4">
            {rows.map(({ item }) => {
              const move = moveOf(item.id);
              const name = contactName(item.contact);
              return (
                <li key={item.id} aria-label={name} className="flex flex-col gap-4 rounded-2xl border p-4 sm:p-5">
                  <div className="flex flex-col gap-0.5">
                    <h3 className="text-lg font-semibold wrap-anywhere">{name}</h3>
                    <p className="text-muted-foreground">
                      {formatAppointment(item.starts_at)} · {item.service.name}
                      {item.attendee_name && ` · para ${item.attendee_name}`}
                    </p>
                  </div>
                  <SlotField
                    who={name}
                    day={move.day}
                    onDayChange={(day) => setMove(item.id, { day, starts_at: "" })}
                    value={move.starts_at}
                    onValueChange={(starts_at) =>
                      setMove(item.id, { ...moveOf(item.id), ...(starts_at ? { error: undefined } : {}), starts_at })
                    }
                    query={{ appointment_id: item.id }}
                    attempt={attempt}
                    taken={ready.filter(({ id }) => id !== item.id).map(({ id }) => moveOf(id).starts_at)}
                    error={move.error ? { message: move.error } : undefined}
                  />
                  {move.starts_at && (
                    <>
                      <NoticePreview
                        text={noticeText({
                          name: item.contact.name,
                          service: item.service.name,
                          attendee: item.attendee_name,
                          previous: item.starts_at,
                          startsAt: move.starts_at,
                          reason,
                        })}
                      />
                      {rows.length > 1 && (
                        <Button variant="secondary" className="sm:self-end" disabled={busy} onClick={() => send([item.id])}>
                          Remarcar só {name.split(" ")[0]}
                        </Button>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      <DialogFooter>
        <DialogClose render={<Button variant="secondary" />}>{rows?.length ? "Agora não" : "Fechar"}</DialogClose>
        {!!rows?.length && (
          <Button disabled={busy || !ready.length} onClick={() => send(ready.map(({ id }) => id))}>
            {busy && <Spinner data-icon="inline-start" />}
            {ready.length ? `Remarcar e avisar ${plural(ready.length, "cliente", "clientes")}` : "Escolha um horário"}
          </Button>
        )}
      </DialogFooter>
    </div>
  );
}
