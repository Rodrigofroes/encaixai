"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useDebounced } from "@/hooks/useDebounced";
import { useResource } from "@/hooks/useResource";
import { contactService } from "@/lib/api/contact.service";
import { changes, showFailure } from "@/lib/forms";
import { contactSchema, type ContactFields, type ContactValues } from "@/lib/validations/contact";
import type { ContactDetail } from "@/types/entities/contactEntity";

export function useContacts(perPage = 20) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const q = useDebounced(search).trim();
  const load = useCallback(() => contactService.list({ page, per_page: perPage, q: q || undefined }), [page, perPage, q]);
  const { data: contacts, meta, error, reload, retry } = useResource(load);
  return {
    contacts,
    meta,
    error,
    reload,
    retry,
    page,
    setPage,
    search,
    setSearch: (text: string) => {
      setSearch(text);
      setPage(1);
    },
    searching: !!q,
  };
}

export function useContact(id: string) {
  const load = useCallback(() => contactService.get(id), [id]);
  const { data: contact, error, retry } = useResource(load);
  return { contact, error, retry };
}

export function useContactForm(contact: ContactDetail) {
  const form = useForm<ContactFields, unknown, ContactValues>({
    resolver: zodResolver(contactSchema),
    defaultValues: { name: contact.name ?? "", notes: contact.notes ?? "" },
  });

  const save = async (values: ContactValues): Promise<boolean> => {
    const changed = changes<ContactValues>(contact, values);
    if (!Object.keys(changed).length) return true;
    const result = await contactService.update(contact.id, changed);
    if (result.success) toast.success("Cliente salvo");
    else showFailure(form, result);
    return result.success;
  };

  return { form, save };
}
