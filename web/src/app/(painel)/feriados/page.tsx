import type { Metadata } from "next";
import { HolidaySection } from "@/components/holidays/holidaySection";

export const metadata: Metadata = { title: "Feriados" };

// A tela só é montada depois do login confirmado (PanelShell)
export const instant = false;

export default function HolidaysPage() {
  return <HolidaySection />;
}
