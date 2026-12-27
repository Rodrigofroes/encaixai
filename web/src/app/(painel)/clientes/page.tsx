import type { Metadata } from "next";
import { ContactSection } from "@/components/contacts/contactSection";

export const metadata: Metadata = { title: "Clientes" };

// A tela só é montada depois do login confirmado (PanelShell)
export const instant = false;

export default function ContactsPage() {
  return <ContactSection />;
}
