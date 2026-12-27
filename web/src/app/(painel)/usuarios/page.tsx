import type { Metadata } from "next";
import { UserSection } from "@/components/users/userSection";

export const metadata: Metadata = { title: "Usuários" };

// A tela só é montada depois do login confirmado (PanelShell)
export const instant = false;

export default function UsersPage() {
  return <UserSection />;
}
