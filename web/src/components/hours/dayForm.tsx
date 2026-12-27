"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import { useFieldArray } from "react-hook-form";
import { TextField } from "@/components/shared/fields";
import { DialogForm } from "@/components/shared/formDialog";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { useBusinessDayForm } from "@/hooks/useBusinessHours";
import { MAX_INTERVALS } from "@/lib/validations/businessHours";
import type { BusinessDay } from "@/types/entities/businessHoursEntity";

export function DayForm({ day, onSaved }: { day: BusinessDay; onSaved: () => void }) {
  const { form, save } = useBusinessDayForm(day);
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "intervals" });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async (values) => {
    if (await save(values)) onSaved();
  });

  return (
    <DialogForm
      title={day.name}
      description="Deixe sem faixas para fechar o dia."
      submitLabel="Salvar horário"
      submitting={isSubmitting}
      error={errors.root?.message ?? errors.intervals?.root?.message ?? errors.intervals?.message}
      onSubmit={submit}
    >
      <FieldGroup>
        {!fields.length && <p className="text-muted-foreground">Fechado o dia todo.</p>}
        {fields.map((field, index) => (
          <div key={field.id} role="group" aria-label={`Faixa ${index + 1}`} className="flex items-start gap-3">
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
              <TextField
                label="Abre"
                type="time"
                error={errors.intervals?.[index]?.opens_at}
                {...form.register(`intervals.${index}.opens_at`)}
              />
              <TextField
                label="Fecha"
                type="time"
                error={errors.intervals?.[index]?.closes_at}
                {...form.register(`intervals.${index}.closes_at`)}
              />
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="mt-7.5"
              aria-label={`Remover faixa ${index + 1}`}
              onClick={() => remove(index)}
            >
              <Trash2Icon />
            </Button>
          </div>
        ))}
        {fields.length < MAX_INTERVALS && (
          <Button variant="outline" onClick={() => append({ opens_at: "", closes_at: "" })}>
            <PlusIcon data-icon="inline-start" />
            Adicionar faixa
          </Button>
        )}
      </FieldGroup>
    </DialogForm>
  );
}
