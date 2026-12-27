"use client";

import { ContactIcon, SearchIcon } from "lucide-react";
import { ContactDialogBody } from "@/components/contacts/contactForm";
import { TextField } from "@/components/shared/fields";
import { FormDialog } from "@/components/shared/formDialog";
import { PageHeader } from "@/components/shared/pageHeader";
import { Pager } from "@/components/shared/pager";
import { EmptyState, ErrorState, RowsSkeleton } from "@/components/shared/states";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useContacts } from "@/hooks/useContact";
import { useDialog } from "@/hooks/useDialog";
import { contactName, formatAppointment, formatMoment, formatPhone, initials } from "@/lib/format";
import type { Contact } from "@/types/entities/contactEntity";

function ContactRow({ contact, onOpen }: { contact: Contact; onOpen: () => void }) {
  const last = contact.last_contact_at && formatMoment(contact.last_contact_at);
  const next = contact.next_appointment_at && formatAppointment(contact.next_appointment_at);
  return (
    // O botão do nome cobre a linha: clicar em qualquer ponto abre, e o teclado tem um alvo só
    <TableRow className="relative text-base">
      <TableCell className="py-4 pl-5 whitespace-normal">
        <div className="flex items-center gap-4">
          <Avatar className="size-12 shrink-0" aria-hidden>
            <AvatarFallback>{initials(contact.name ?? "") || "?"}</AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col gap-0.5">
            <button
              type="button"
              onClick={onOpen}
              className="text-left font-medium wrap-anywhere outline-none after:absolute after:inset-0 focus-visible:after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
            >
              {contactName(contact)}
            </button>
            {contact.name && (
              <span className="text-sm text-muted-foreground md:hidden">{formatPhone(contact.phone)}</span>
            )}
            <span className="text-sm text-muted-foreground md:hidden">{next ?? "Sem horário marcado"}</span>
          </div>
        </div>
      </TableCell>
      <TableCell className="max-md:hidden">{formatPhone(contact.phone)}</TableCell>
      <TableCell className="text-muted-foreground max-lg:hidden">{last ?? "—"}</TableCell>
      <TableCell className="pr-5 max-md:hidden">{next ?? <span className="text-muted-foreground">Nenhum</span>}</TableCell>
    </TableRow>
  );
}

export function ContactSection() {
  const { contacts, meta, error, retry, reload, page, setPage, search, setSearch, searching } = useContacts();
  const dialog = useDialog<Contact>();
  return (
    <>
      <PageHeader title="Clientes" description="Quem já escreveu no WhatsApp entra aqui sozinho.">
        <div className="w-full sm:w-80">
          <TextField
            label="Buscar"
            icon={SearchIcon}
            type="search"
            autoComplete="off"
            maxLength={100}
            placeholder="Nome ou telefone"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </PageHeader>

      {!contacts ? (
        error ? <ErrorState message={error} onRetry={retry} /> : <RowsSkeleton />
      ) : !contacts.length ? (
        <EmptyState
          icon={ContactIcon}
          title={searching ? "Ninguém encontrado" : "Nenhum cliente ainda"}
          description={searching ? "Tente outro nome ou parte do telefone." : "Eles aparecem quando escrevem no WhatsApp."}
        />
      ) : (
        <Card size="sm" className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader className="max-md:sr-only">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="h-14 pl-5">Cliente</TableHead>
                  <TableHead className="max-md:hidden">Telefone</TableHead>
                  <TableHead className="max-lg:hidden">Último contato</TableHead>
                  <TableHead className="pr-5 max-md:hidden">Próximo horário</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {contacts.map((contact) => (
                  <ContactRow key={contact.id} contact={contact} onOpen={() => dialog.show(contact)} />
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      <Pager meta={meta} page={page} onPageChange={setPage} />

      <FormDialog open={dialog.open} onOpenChange={dialog.onOpenChange}>
        {dialog.item && (
          <ContactDialogBody
            key={dialog.turn}
            initial={dialog.item}
            onSaved={() => {
              dialog.onOpenChange(false);
              void reload();
            }}
          />
        )}
      </FormDialog>
    </>
  );
}
