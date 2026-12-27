"use client";

import { TriangleAlertIcon } from "lucide-react";
import { Controller, useWatch } from "react-hook-form";
import { SwitchField, TextField } from "@/components/shared/fields";
import { FilterTabs } from "@/components/shared/filterTabs";
import { DialogForm } from "@/components/shared/formDialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { FieldGroup } from "@/components/ui/field";
import { useHolidayForm } from "@/hooks/useHoliday";
import type { Holiday } from "@/types/entities/holidayEntity";

const PERIODS = { whole: "Dia inteiro", part: "Parte do dia" };

export function HolidayForm({ onSaved }: { onSaved: (holiday: Holiday) => void }) {
  const { form, create } = useHolidayForm();
  const { errors, isSubmitting } = form.formState;
  const wholeDay = useWatch({ control: form.control, name: "whole_day" });

  const submit = form.handleSubmit(async (values) => {
    const holiday = await create(values);
    if (holiday) onSaved(holiday);
  });

  return (
    <DialogForm
      title="Novo feriado"
      submitLabel="Salvar feriado"
      submitting={isSubmitting}
      error={errors.root?.message}
      onSubmit={submit}
    >
      <FieldGroup>
        <div className="grid gap-6 sm:grid-cols-2 sm:gap-4">
          <TextField label="Nome" autoComplete="off" error={errors.name} {...form.register("name")} />
          <TextField label="Data" type="date" min="2000-01-01" max="2100-12-31" error={errors.date} {...form.register("date")} />
        </div>
        <Controller
          control={form.control}
          name="whole_day"
          render={({ field }) => (
            <FilterTabs
              label="Período"
              options={PERIODS}
              value={field.value ? "whole" : "part"}
              onValueChange={(value) => field.onChange(value === "whole")}
            />
          )}
        />
        {!wholeDay && (
          <div className="grid grid-cols-2 gap-4">
            <TextField
              label="Fecha a partir de"
              type="time"
              hint="Vazio = desde o começo do dia"
              error={errors.closed_from}
              {...form.register("closed_from")}
            />
            <TextField
              label="Até"
              type="time"
              hint="Vazio = até o fim do dia"
              error={errors.closed_until}
              {...form.register("closed_until")}
            />
          </div>
        )}
        <Controller
          control={form.control}
          name="repeats_yearly"
          render={({ field }) => (
            <SwitchField
              label="Repetir todo ano"
              hint="Vale para os próximos anos na mesma data."
              checked={field.value}
              onCheckedChange={field.onChange}
            />
          )}
        />
        <Alert variant="warning" role="note">
          <TriangleAlertIcon aria-hidden />
          <AlertTitle>Agendamentos já marcados não são cancelados</AlertTitle>
          <AlertDescription>Se houver clientes marcados, a lista abre para você remarcar.</AlertDescription>
        </Alert>
      </FieldGroup>
    </DialogForm>
  );
}
