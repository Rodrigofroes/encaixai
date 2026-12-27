"use client";

import { useState } from "react";
import { Controller, useWatch } from "react-hook-form";
import { ContactPicker } from "@/components/agenda/contactPicker";
import { NoticePreview } from "@/components/agenda/noticePreview";
import { SlotField } from "@/components/agenda/slotField";
import { TextField } from "@/components/shared/fields";
import { DialogForm } from "@/components/shared/formDialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAppointmentForm } from "@/hooks/useAppointment";
import { useResource } from "@/hooks/useResource";
import { serviceService } from "@/lib/api/service.service";
import { noticeText } from "@/lib/notice";
import type { Contact } from "@/types/entities/contactEntity";

export function AppointmentForm({ initialDay, onSaved }: { initialDay: string; onSaved: () => void }) {
  const { form, create } = useAppointmentForm();
  const { errors, isSubmitting, submitCount } = form.formState;
  const [contact, setContact] = useState<Contact | null>(null);
  const [day, setDay] = useState(initialDay);
  const { data: services, error: servicesError } = useResource(serviceService.list);
  const active = services?.filter((service) => service.active) ?? [];
  const [serviceId, startsAt, attendee] = useWatch({
    control: form.control,
    name: ["service_id", "starts_at", "attendee_name"],
  });
  const service = active.find(({ id }) => id === serviceId);

  const submit = form.handleSubmit(async (values) => {
    if (await create(values)) onSaved();
  });

  return (
    <DialogForm
      title="Novo agendamento"
      submitLabel="Marcar e avisar"
      submitting={isSubmitting}
      error={errors.root?.message}
      onSubmit={submit}
    >
      <FieldGroup>
        <Controller
          control={form.control}
          name="contact_id"
          render={({ field }) => (
            <ContactPicker
              contact={contact}
              onContactChange={(next) => {
                setContact(next);
                field.onChange(next?.id ?? "");
                if (next) form.clearErrors("contact_id");
              }}
              error={errors.contact_id}
            />
          )}
        />
        <Controller
          control={form.control}
          name="service_id"
          render={({ field }) => (
            <Field data-invalid={!!errors.service_id}>
              <FieldLabel htmlFor="servico">Serviço</FieldLabel>
              <Select
                items={active.map(({ id, name }) => ({ value: id, label: name }))}
                value={field.value || null}
                onValueChange={(value) => {
                  if (!value) return;
                  field.onChange(value);
                  form.clearErrors("service_id");
                  form.setValue("starts_at", "");
                }}
                disabled={!active.length}
              >
                <SelectTrigger id="servico" aria-invalid={!!errors.service_id}>
                  <SelectValue placeholder="Escolha" />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {active.map(({ id, name }) => (
                    <SelectItem key={id} value={id}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.service_id ? (
                <FieldError>{errors.service_id.message}</FieldError>
              ) : servicesError && !services ? (
                <FieldError>{servicesError}</FieldError>
              ) : (
                services && !active.length && <FieldDescription>Nenhum serviço ativo.</FieldDescription>
              )}
            </Field>
          )}
        />
        <Controller
          control={form.control}
          name="starts_at"
          render={({ field }) => (
            <SlotField
              day={day}
              onDayChange={setDay}
              value={field.value}
              onValueChange={(value) => {
                field.onChange(value);
                form.clearErrors("starts_at");
              }}
              query={serviceId ? { service_id: serviceId } : null}
              attempt={submitCount}
              error={errors.starts_at}
            />
          )}
        />
        <TextField
          label="Para quem (opcional)"
          autoComplete="off"
          hint="Só se não for o próprio cliente."
          error={errors.attendee_name}
          {...form.register("attendee_name")}
        />
        {contact && service && startsAt && (
          <NoticePreview text={noticeText({ name: contact.name, service: service.name, attendee, startsAt })} />
        )}
      </FieldGroup>
    </DialogForm>
  );
}
