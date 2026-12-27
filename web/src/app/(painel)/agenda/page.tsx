import type { Metadata } from "next";
import { AgendaSection } from "@/components/agenda/agendaSection";

export const metadata: Metadata = { title: "Agenda" };

// A tela só é montada depois do login confirmado (PanelShell)
export const instant = false;

export default function AgendaPage() {
  return <AgendaSection />;
}
