"use client";

import { SearchIcon } from "lucide-react";
import { TextField } from "@/components/shared/fields";
import { Button } from "@/components/ui/button";
import { useContacts } from "@/hooks/useContact";
import { contactName, formatPhone } from "@/lib/format";
import type { Contact } from "@/types/entities/contactEntity";

interface ContactPickerProps {
  contact: Contact | null;
  onContactChange: (contact: Contact | null) => void;
  error?: { message?: string };
}

export function ContactPicker({ contact, onContactChange, error }: ContactPickerProps) {
  const { contacts, search, setSearch, error: failure } = useContacts(5);
  if (contact) {
    return (
      <div className="flex items-center gap-4 rounded-xl bg-secondary px-5 py-3.5">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{contactName(contact)}</p>
          <p className="text-sm text-muted-foreground">{formatPhone(contact.phone)}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => onContactChange(null)}>
          Trocar
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <TextField
        label="Cliente"
        icon={SearchIcon}
        type="search"
        autoComplete="off"
        maxLength={100}
        placeholder="Nome ou telefone"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        error={error ?? (failure && !contacts ? { message: failure } : undefined)}
      />
      {contacts &&
        (contacts.length ? (
          <ul aria-label="Clientes encontrados" className="flex max-h-56 flex-col overflow-y-auto rounded-xl border p-1.5">
            {contacts.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onContactChange(item)}
                  className="flex min-h-12 w-full items-center justify-between gap-4 rounded-lg px-3.5 py-2 text-left outline-none hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="min-w-0 truncate font-medium">{contactName(item)}</span>
                  {item.name && <span className="shrink-0 text-sm text-muted-foreground">{formatPhone(item.phone)}</span>}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            Ninguém encontrado. O cliente entra na lista quando escreve no WhatsApp.
          </p>
        ))}
    </div>
  );
}
