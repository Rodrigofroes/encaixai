"use client";

import { ClockIcon, PencilIcon, RepeatIcon } from "lucide-react";
import { CopyForm } from "@/components/hours/copyForm";
import { DayForm } from "@/components/hours/dayForm";
import { ConfirmDialog } from "@/components/shared/confirmDialog";
import { FormDialog } from "@/components/shared/formDialog";
import { PageHeader } from "@/components/shared/pageHeader";
import { ErrorState, RowsSkeleton } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useBusinessHours } from "@/hooks/useBusinessHours";
import { useDialog } from "@/hooks/useDialog";
import { cn } from "cn";
import type { BusinessDay } from "@/types/entities/businessHoursEntity";

export function HoursSection() {
  const { days, error, retry, reload, close, copy } = useBusinessHours();
  const editor = useDialog<BusinessDay>();
  const closing = useDialog<BusinessDay>();
  const copying = useDialog();

  return (
    <>
      <PageHeader title="Horários" description="As mudanças valem na próxima mensagem do cliente.">
        {days?.some((day) => day.intervals.length) && (
          <Button variant="secondary" onClick={() => copying.show()}>
            <RepeatIcon data-icon="inline-start" />
            Copiar para outros dias
          </Button>
        )}
      </PageHeader>

      {!days ? (
        error ? <ErrorState message={error} onRetry={retry} /> : <RowsSkeleton count={7} />
      ) : (
        <ul className="flex flex-1 flex-col gap-3">
          {days.map((day) => {
            const isOpen = day.intervals.length > 0;
            return (
              <li key={day.weekday} className="flex flex-1 flex-col">
                <Card size="sm" className="flex-1 justify-center">
                  <CardContent className="flex flex-wrap items-center gap-x-4 gap-y-4 md:gap-x-6">
                    <Switch
                      aria-label={`Atender: ${day.name}`}
                      checked={isOpen}
                      onCheckedChange={(checked) => (checked ? editor : closing).show(day)}
                    />
                    <h2 className={cn("min-w-0 flex-1 text-lg font-semibold md:w-40 md:flex-none", !isOpen && "text-muted-foreground")}>
                      {day.name}
                    </h2>
                    <div className="flex flex-wrap gap-2.5 max-md:order-last max-md:basis-full md:flex-1">
                      {day.intervals.map((interval) => (
                        <span
                          key={interval.opens_at}
                          className="flex h-13 items-center gap-2.5 rounded-lg bg-secondary px-4.5 font-medium"
                        >
                          <ClockIcon aria-hidden className="size-5 text-muted-foreground" />
                          {interval.opens_at} – {interval.closes_at}
                        </span>
                      ))}
                      {!isOpen && <span className="text-muted-foreground">Fechado</span>}
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="ml-auto max-sm:size-11 max-sm:px-0"
                      aria-label={`Editar ${day.name}`}
                      onClick={() => editor.show(day)}
                    >
                      <PencilIcon data-icon="inline-start" />
                      <span className="max-sm:hidden">Editar</span>
                    </Button>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <FormDialog open={editor.open} onOpenChange={editor.onOpenChange}>
        {editor.item && (
          <DayForm
            key={editor.turn}
            day={editor.item}
            onSaved={() => {
              editor.onOpenChange(false);
              void reload();
            }}
          />
        )}
      </FormDialog>
      <FormDialog open={copying.open} onOpenChange={copying.onOpenChange}>
        {days && (
          <CopyForm key={copying.turn} days={days} onCopy={copy} onDone={() => copying.onOpenChange(false)} />
        )}
      </FormDialog>
      <ConfirmDialog
        open={closing.open}
        onOpenChange={closing.onOpenChange}
        title={`Fechar ${closing.item?.name.toLowerCase()}?`}
        description="As faixas desse dia são apagadas e o agente para de oferecer horários nele. Os agendamentos já marcados são mantidos."
        confirmLabel="Fechar o dia"
        onConfirm={async () => !!closing.item && close(closing.item)}
      />
    </>
  );
}
