"use client";

import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "lucide-react";
import { cn } from "cn";
import { useState } from "react";
import { AgendaGrid } from "@/components/agenda/agendaGrid";
import { AppointmentDetails, SYNC_BADGE } from "@/components/agenda/appointmentDetails";
import { AppointmentForm } from "@/components/agenda/appointmentForm";
import { RescheduleForm } from "@/components/agenda/rescheduleForm";
import { FilterTabs } from "@/components/shared/filterTabs";
import { FormDialog } from "@/components/shared/formDialog";
import { PageHeader } from "@/components/shared/pageHeader";
import { ErrorState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAgenda } from "@/hooks/useAppointment";
import { useDialog } from "@/hooks/useDialog";
import { onDay, weekdayOf } from "@/lib/agenda";
import { formatLongDay, formatPeriod, plural, toDay } from "@/lib/format";
import type { Appointment } from "@/types/entities/appointmentEntity";
import { WEEKDAY_NAME } from "@/types/entities/businessHoursEntity";

const VIEWS = { day: "Dia", week: "Semana" };

export function AgendaSection() {
  const agenda = useAgenda();
  const { day, week, appointments, hours, holidays } = agenda;
  const [view, setView] = useState<keyof typeof VIEWS>("week");
  const details = useDialog<Appointment>();
  const moving = useDialog<Appointment>();
  const creation = useDialog();
  const today = toDay(new Date());
  const ready = appointments && hours && holidays;
  // No celular é sempre um dia por vez
  const wideOnly = view === "week" ? "max-lg:hidden" : "hidden";
  const single = view === "week" ? "lg:hidden" : "";

  const arrows = (step: number, unit: string, className?: string) => (
    <div className={cn("flex items-center gap-2", className)}>
      <Button variant="secondary" size="icon" aria-label={`Voltar ${unit}`} onClick={() => agenda.move(-step)}>
        <ChevronLeftIcon />
      </Button>
      <Button variant="secondary" disabled={day === today} onClick={() => agenda.setDay(today)}>
        Hoje
      </Button>
      <Button variant="secondary" size="icon" aria-label={`Avançar ${unit}`} onClick={() => agenda.move(step)}>
        <ChevronRightIcon />
      </Button>
    </div>
  );

  return (
    <>
      <PageHeader title="Agenda">
        {arrows(7, "uma semana", wideOnly)}
        {arrows(1, "um dia", single)}
        <div className="max-lg:hidden">
          <FilterTabs label="Visão" options={VIEWS} value={view} onValueChange={setView} />
        </div>
        <Button onClick={() => creation.show()}>
          <PlusIcon data-icon="inline-start" />
          Novo agendamento
        </Button>
      </PageHeader>

      <p className={cn("text-lg font-semibold", wideOnly)}>{formatPeriod(week[0], week[6])}</p>
      <p className={cn("text-lg font-semibold", single)}>{formatLongDay(day)}</p>

      <div role="group" aria-label="Dias da semana" className="grid grid-cols-7 gap-1.5 lg:hidden">
        {week.map((item) => {
          const count = onDay(appointments ?? [], item).length;
          return (
            <button
              key={item}
              type="button"
              aria-pressed={item === day}
              aria-label={`${WEEKDAY_NAME[weekdayOf(item)]}, dia ${Number(item.slice(8))}, ${plural(count, "agendamento", "agendamentos")}`}
              onClick={() => agenda.setDay(item)}
              className={cn(
                "flex min-h-19 flex-col items-center justify-center rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring",
                item === day ? "bg-primary text-primary-foreground" : "bg-card",
              )}
            >
              <span className="text-xs">{WEEKDAY_NAME[weekdayOf(item)].slice(0, 3)}</span>
              <span className="text-lg font-semibold">{Number(item.slice(8))}</span>
              <span className={cn("mt-1 size-1.5 rounded-full", count && (item === day ? "bg-primary-foreground" : "bg-highlight"))} />
            </button>
          );
        })}
      </div>

      {!ready ? (
        agenda.error ? (
          <ErrorState message={agenda.error} onRetry={agenda.retry} />
        ) : (
          <div role="status" className="flex flex-1 flex-col">
            <span className="sr-only">Carregando</span>
            <Skeleton aria-hidden className="min-h-120 flex-1 rounded-2xl" />
          </div>
        )
      ) : (
        <>
          {agenda.error && (
            <p role="alert" className="text-sm text-destructive">
              A agenda não está atualizando.
            </p>
          )}
          <AgendaGrid className={wideOnly} days={week} {...{ today, appointments, hours, holidays }} onOpen={details.show} />
          <AgendaGrid
            className={single}
            days={[day]}
            appointments={onDay(appointments, day)}
            {...{ today, hours, holidays }}
            onOpen={details.show}
          />
          <div className="flex flex-wrap gap-2">
            {Object.values(SYNC_BADGE).map(({ variant, label }) => (
              <Badge key={variant} variant={variant} dot>
                {label}
              </Badge>
            ))}
          </div>
        </>
      )}

      <FormDialog open={details.open} onOpenChange={details.onOpenChange}>
        {details.item && (
          <AppointmentDetails
            key={details.turn}
            initial={details.item}
            onReschedule={(item) => {
              details.onOpenChange(false);
              moving.show(item);
            }}
          />
        )}
      </FormDialog>
      <FormDialog open={moving.open} onOpenChange={moving.onOpenChange}>
        {moving.item && (
          <RescheduleForm
            key={moving.turn}
            appointment={moving.item}
            onSaved={() => {
              moving.onOpenChange(false);
              void agenda.reload();
            }}
          />
        )}
      </FormDialog>
      <FormDialog open={creation.open} onOpenChange={creation.onOpenChange}>
        <AppointmentForm
          key={creation.turn}
          initialDay={day < today ? today : day}
          onSaved={() => {
            creation.onOpenChange(false);
            void agenda.reload();
          }}
        />
      </FormDialog>
    </>
  );
}
