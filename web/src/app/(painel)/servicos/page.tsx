import type { Metadata } from "next";
import { ServiceSection } from "@/components/services/serviceSection";

export const metadata: Metadata = { title: "Serviços" };

// A tela só é montada depois do login confirmado (PanelShell)
export const instant = false;

export default function ServicesPage() {
  return <ServiceSection />;
}
