"use client";

import { useState } from "react";
import { DialogForm } from "@/components/shared/formDialog";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { BusinessDay } from "@/types/entities/businessHoursEntity";

interface CopyFormProps {
  days: BusinessDay[];
  /** Devolve os dias que falharam. */
  onCopy: (source: BusinessDay, targets: BusinessDay[]) => Promise<BusinessDay[]>;
  onDone: () => void;
}

export function CopyForm({ days, onCopy, onDone }: CopyFormProps) {
  const open = days.filter((day) => day.intervals.length);
  const [from, setFrom] = useState(open[0].weekday);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const targets = days.filter((day) => day.weekday !== from && selected.includes(day.weekday));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!targets.length) return setError("Escolha ao menos um dia para receber o horário");
    setError(undefined);
    setBusy(true);
    const failed = await onCopy(days[from], targets);
    setBusy(false);
    if (failed.length) setSelected(failed.map((day) => day.weekday));
    else onDone();
  };

  const toggle = (weekday: number) =>
    setSelected((current) =>
      current.includes(weekday) ? current.filter((value) => value !== weekday) : [...current, weekday],
    );

  return (
    <DialogForm
      title="Copiar para outros dias"
      description="O horário atual dos dias escolhidos é substituído."
      submitLabel="Copiar horário"
      submitting={busy}
      error={error}
      onSubmit={submit}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="copiar-de">Copiar de</FieldLabel>
          <Select
            items={open.map((day) => ({ value: day.weekday, label: day.name }))}
            value={from}
            onValueChange={(value) => value !== null && setFrom(value)}
          >
            <SelectTrigger id="copiar-de">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {open.map((day) => (
                <SelectItem key={day.weekday} value={day.weekday}>
                  {day.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <div role="group" aria-label="Copiar para" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {days
            .filter((day) => day.weekday !== from)
            .map((day) => {
              const pressed = selected.includes(day.weekday);
              return (
                <Button
                  key={day.weekday}
                  variant={pressed ? "highlight" : "secondary"}
                  className="px-3"
                  aria-pressed={pressed}
                  onClick={() => toggle(day.weekday)}
                >
                  {day.name}
                </Button>
              );
            })}
        </div>
      </FieldGroup>
    </DialogForm>
  );
}
