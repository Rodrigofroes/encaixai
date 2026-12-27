import type { Metadata } from "next";
import { WhatsappSection } from "@/components/whatsapp/whatsappSection";

export const metadata: Metadata = { title: "WhatsApp" };

// A tela só é montada depois do login confirmado (PanelShell)
export const instant = false;

export default function WhatsappPage() {
  return <WhatsappSection />;
}
