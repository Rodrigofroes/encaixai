import type { Metadata } from "next";
import { HoursSection } from "@/components/hours/hoursSection";

export const metadata: Metadata = { title: "Horários" };

// A tela só é montada depois do login confirmado (PanelShell)
export const instant = false;

export default function HoursPage() {
  return <HoursSection />;
}
