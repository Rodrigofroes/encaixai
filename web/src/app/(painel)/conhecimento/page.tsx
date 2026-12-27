import type { Metadata } from "next";
import { DocumentSection } from "@/components/knowledge/documentSection";

export const metadata: Metadata = { title: "Conhecimento" };

// A tela só é montada depois do login confirmado (PanelShell)
export const instant = false;

export default function KnowledgePage() {
  return <DocumentSection />;
}
