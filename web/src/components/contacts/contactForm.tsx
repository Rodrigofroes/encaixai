"use client";

import { MessageCircleIcon } from "lucide-react";
import Link from "next/link";
import { TextareaField, TextField } from "@/components/shared/fields";
import { DialogForm } from "@/components/shared/formDialog";
import { Button } from "@/components/ui/button";
import { DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { useContact, useContactForm } from "@/hooks/useContact";
import { contactName, formatAppointment, formatDate, formatPhone } from "@/lib/format";
import type { Contact, ContactAppointment, ContactDetail } from "@/types/entities/contactEntity";

function describe({ service, attendee_name, status, starts_at }: ContactAppointment): string {
  const state = status === "cancelled" ? "cancelado" : new Date(starts_at) < new Date() ? "já passou" : null;
  return [service, attendee_name && `para ${attendee_name}`, state].filter(Boolean).join(" · ");
}

export function ContactDialogBody({ initial, onSaved }: { initial: Contact; onSaved: () => void }) {
  const { contact, error, retry } = useContact(initial.id);
  if (contact) return <ContactForm contact={contact} onSaved={onSaved} />;
  return (
    <div className="flex flex-col gap-6">
      <DialogHeader>
        <DialogTitle>{contactName(initial)}</DialogTitle>
      </DialogHeader>
      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 text-destructive">
          {error}
          <Button variant="secondary" size="sm" onClick={retry}>
            Tentar de novo
          </Button>
        </div>
      ) : (
        <div role="status">
          <span className="sr-only">Carregando</span>
          <Skeleton aria-hidden className="h-72 rounded-xl" />
        </div>
      )}
    </div>
  );
}

function ContactForm({ contact, onSaved }: { contact: ContactDetail; onSaved: () => void }) {
  const { form, save } = useContactForm(contact);
  const { errors, isSubmitting } = form.formState;
  const submit = form.handleSubmit(async (values) => {
    if (await save(values)) onSaved();
  });
  return (
    <DialogForm
      title={contactName(contact)}
      description={`${formatPhone(contact.phone)} · cliente desde ${formatDate(contact.created_at)}`}
      submitLabel="Salvar"
      submitting={isSubmitting}
      error={errors.root?.message}
      onSubmit={submit}
    >
      <FieldGroup>
        <TextField
          label="Nome"
          autoComplete="off"
          hint="Vazio = volta a valer o nome do WhatsApp."
          error={errors.name}
          {...form.register("name")}
        />
        <TextareaField
          label="Observações"
          hint="Só a equipe vê. O agente não usa."
          error={errors.notes}
          {...form.register("notes")}
        />
      </FieldGroup>
      <section className="flex flex-col gap-3">
        <h3 className="font-semibold">Agendamentos</h3>
        {contact.appointments.length ? (
          <ul className="flex max-h-60 flex-col gap-3 overflow-y-auto">
            {contact.appointments.map((item) => (
              <li key={item.id} className="flex flex-col gap-0.5">
                <span className="font-medium">{formatAppointment(item.starts_at)}</span>
                <span className="text-sm text-muted-foreground">{describe(item)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">Nenhum ainda.</p>
        )}
      </section>
      <Button
        variant="outline"
        className="self-start"
        nativeButton={false}
        render={<Link href={`/conversas?conversa=${contact.id}`} />}
      >
        <MessageCircleIcon data-icon="inline-start" />
        Abrir conversa
      </Button>
    </DialogForm>
  );
}
