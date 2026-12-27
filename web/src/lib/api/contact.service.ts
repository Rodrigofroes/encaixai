import { request } from "@/lib/api/client";
import type { ContactValues } from "@/lib/validations/contact";
import type { Contact, ContactDetail } from "@/types/entities/contactEntity";

export const contactService = {
  list: (params: { page: number; per_page?: number; q?: string }) => request<Contact[]>({ url: "/contacts", params }),
  get: (id: string) => request<ContactDetail>({ url: `/contacts/${id}` }),
  update: (id: string, data: Partial<ContactValues>) =>
    request<ContactDetail>({ method: "PATCH", url: `/contacts/${id}`, data }),
};
