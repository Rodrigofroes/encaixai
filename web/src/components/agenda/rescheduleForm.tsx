"use client";

import { useState } from "react";
import { Controller, useWatch } from "react-hook-form";
import { NoticePreview } from "@/components/agenda/noticePreview";
import { SlotField } from "@/components/agenda/slotField";
import { TextareaField } from "@/components/shared/fields";
import { DialogForm } from "@/components/shared/formDialog";
import { FieldGroup } from "@/components/ui/field";
import { useRescheduleForm } from "@/hooks/useAppointment";
import { contactName, formatFull, toDay } from "@/lib/format";
import { noticeText } from "@/lib/notice";
import type { Appointment } from "@/types/entities/appointmentEntity";

export function RescheduleForm({ appointment, onSaved }: { appointment: Appointment; onSaved: () => void }) {
  const { form, save } = useRescheduleForm(appointment);
  const { errors, isSubmitting, submitCount } = form.formState;
  const [day, setDay] = useState(() => toDay(new Date(appointment.starts_at)));
  const [startsAt, reason] = useWatch({ control: form.control, name: ["starts_at", "reason"] });

  const submit = form.handleSubmit(async (values) => {
    if (await save(values)) onSaved();
  });

  return (
    <DialogForm
      title={`Remarcar ${contactName(appointment.contact)}`}
      description={`${appointment.service.name}, marcado para ${formatFull(appointment.starts_at)}.`}
      submitLabel="Remarcar e avisar"
      submitting={isSubmitting}
      error={errors.root?.message}
      onSubmit={submit}
    >
      <FieldGroup>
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
              query={{ appointment_id: appointment.id }}
              attempt={submitCount}
              error={errors.starts_at}
            />
          )}
        />
        <TextareaField label="Motivo" maxLength={200} error={errors.reason} {...form.register("reason")} />
        {startsAt && (
          <NoticePreview
            text={noticeText({
              name: appointment.contact.name,
              service: appointment.service.name,
              attendee: appointment.attendee_name,
              previous: appointment.starts_at,
              startsAt,
              reason,
            })}
          />
        )}
      </FieldGroup>
    </DialogForm>
  );
}
