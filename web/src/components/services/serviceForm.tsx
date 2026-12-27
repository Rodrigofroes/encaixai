"use client";

import { ClockIcon } from "lucide-react";
import { Controller } from "react-hook-form";
import { SwitchField, TextareaField, TextField } from "@/components/shared/fields";
import { DialogForm } from "@/components/shared/formDialog";
import { FieldGroup } from "@/components/ui/field";
import { useServiceForm } from "@/hooks/useService";
import type { Service } from "@/types/entities/serviceEntity";

interface ServiceFormProps {
  service?: Service;
  onSaved: () => void;
}

export function ServiceForm({ service, onSaved }: ServiceFormProps) {
  const { form, create, update } = useServiceForm(service);
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async (values) => {
    if (await (service ? update(service, values) : create(values))) onSaved();
  });

  return (
    <DialogForm
      title={service ? "Editar serviço" : "Novo serviço"}
      description={service ? "Os agendamentos já marcados não mudam." : "O agente passa a oferecer assim que você salvar."}
      submitLabel="Salvar serviço"
      submitting={isSubmitting}
      error={errors.root?.message}
      onSubmit={submit}
    >
      <FieldGroup>
        <TextField label="Nome" autoComplete="off" error={errors.name} {...form.register("name")} />
        <TextareaField label="Descrição (opcional)" error={errors.description} {...form.register("description")} />
        <div className="grid gap-6 sm:grid-cols-2 sm:gap-4">
          <TextField
            label="Duração"
            icon={ClockIcon}
            after="min"
            inputMode="numeric"
            autoComplete="off"
            error={errors.duration_minutes}
            {...form.register("duration_minutes")}
          />
          <TextField
            label="Preço"
            before="R$"
            inputMode="decimal"
            autoComplete="off"
            hint="Vazio = o agente não informa preço"
            error={errors.price_cents}
            {...form.register("price_cents")}
          />
        </div>
        <Controller
          control={form.control}
          name="active"
          render={({ field }) => (
            <SwitchField
              label="Ativo"
              hint="Inativo não é oferecido, e os agendamentos são mantidos."
              checked={field.value}
              onCheckedChange={field.onChange}
            />
          )}
        />
      </FieldGroup>
    </DialogForm>
  );
}
