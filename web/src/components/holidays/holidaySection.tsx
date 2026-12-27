"use client";

import { PlusIcon, Trash2Icon, TreePalmIcon, UsersIcon } from "lucide-react";
import { HolidayClients } from "@/components/holidays/holidayClients";
import { HolidayForm } from "@/components/holidays/holidayForm";
import { MonthCalendar } from "@/components/holidays/monthCalendar";
import { ConfirmDialog } from "@/components/shared/confirmDialog";
import { FormDialog } from "@/components/shared/formDialog";
import { PageHeader } from "@/components/shared/pageHeader";
import { EmptyState, ErrorState, RowsSkeleton } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { useDialog } from "@/hooks/useDialog";
import { useHolidays } from "@/hooks/useHoliday";
import { plural, toDay } from "@/lib/format";
import { describePeriod, sortByNext } from "@/lib/holidays";
import type { Holiday } from "@/types/entities/holidayEntity";

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

interface HolidayRowProps {
  holiday: Holiday;
  next: string | null;
  onOpenClients: () => void;
  onRemove: () => void;
}

function HolidayRow({ holiday, next, onOpenClients, onRemove }: HolidayRowProps) {
  const [year, month, day] = holiday.date.split("-");
  return (
    <Card size="sm">
      <CardContent className="flex items-center gap-4 sm:gap-5">
        <div className="flex size-16 shrink-0 flex-col items-center justify-center rounded-xl bg-secondary sm:size-18">
          <span className="text-2xl font-semibold">{day}</span>
          <span className="text-xs text-muted-foreground">{MONTHS[Number(month) - 1]}</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
            <h2 className="text-lg font-semibold wrap-break-word">{holiday.name}</h2>
            <p className="text-muted-foreground">{describePeriod(holiday)}</p>
          </div>
          {holiday.repeats_yearly ? (
            <Badge variant="info" dot>
              Todo ano
            </Badge>
          ) : (
            <Badge variant="secondary" dot>
              {next ? `Só em ${year}` : `Já passou (${year})`}
            </Badge>
          )}
          {holiday.affected_appointments > 0 && (
            <Button size="sm" variant="secondary" onClick={onOpenClients}>
              <UsersIcon data-icon="inline-start" />
              {plural(holiday.affected_appointments, "cliente marcado", "clientes marcados")}
            </Button>
          )}
        </div>
        <Button variant="ghost" size="icon" aria-label={`Remover ${holiday.name}`} onClick={onRemove}>
          <Trash2Icon />
        </Button>
      </CardContent>
    </Card>
  );
}

export function HolidaySection() {
  const { holidays, error, retry, reload, remove } = useHolidays();
  const creation = useDialog();
  const removal = useDialog<Holiday>();
  const clients = useDialog<Holiday>();
  const today = toDay(new Date());
  const [year, month] = today.split("-").map(Number);

  const addButton = (
    <Button onClick={() => creation.show()}>
      <PlusIcon data-icon="inline-start" />
      Novo feriado
    </Button>
  );

  return (
    <>
      <PageHeader title="Feriados" description="O agente não marca nesses dias e oferece outra data.">
        {!!holidays?.length && addButton}
      </PageHeader>

      {!holidays ? (
        error ? <ErrorState message={error} onRetry={retry} /> : <RowsSkeleton />
      ) : !holidays.length ? (
        <EmptyState
          icon={TreePalmIcon}
          title="Nenhum feriado cadastrado"
          description="O agente segue o horário normal todos os dias."
        >
          {addButton}
        </EmptyState>
      ) : (
        <div className="grid flex-1 items-start gap-5 xl:grid-cols-[1fr_26rem]">
          <ul className="flex flex-col gap-3">
            {sortByNext(holidays, today).map(({ holiday, next }) => (
              <li key={holiday.id}>
                <HolidayRow
                  holiday={holiday}
                  next={next}
                  onOpenClients={() => clients.show(holiday)}
                  onRemove={() => removal.show(holiday)}
                />
              </li>
            ))}
          </ul>
          <Card className="max-xl:hidden">
            <CardContent className="flex flex-col gap-6">
              <MonthCalendar year={year} month={month - 1} today={today} holidays={holidays} />
              <Separator />
              <MonthCalendar year={year} month={month} today={today} holidays={holidays} />
            </CardContent>
          </Card>
        </div>
      )}

      <FormDialog open={creation.open} onOpenChange={creation.onOpenChange}>
        <HolidayForm
          key={creation.turn}
          onSaved={(holiday) => {
            creation.onOpenChange(false);
            void reload();
            if (holiday.affected_appointments) clients.show(holiday);
          }}
        />
      </FormDialog>
      <FormDialog open={clients.open} onOpenChange={clients.onOpenChange}>
        {clients.item && <HolidayClients key={clients.turn} holiday={clients.item} onChanged={reload} />}
      </FormDialog>
      <ConfirmDialog
        open={removal.open}
        onOpenChange={removal.onOpenChange}
        title={`Remover ${removal.item?.name}?`}
        description="O agente volta a oferecer horários nessa data. Para corrigir um feriado, remova e cadastre de novo."
        confirmLabel="Remover"
        onConfirm={async () => !!removal.item && remove(removal.item)}
      />
    </>
  );
}
