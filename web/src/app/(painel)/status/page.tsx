import type { Metadata } from "next";
import { StatusSection } from "@/components/status/statusSection";

export const metadata: Metadata = { title: "Status" };

// A tela só é montada depois do login confirmado (PanelShell)
export const instant = false;

export default function StatusPage() {
  return <StatusSection />;
}
