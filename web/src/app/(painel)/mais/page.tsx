import type { Metadata } from "next";
import { MoreMenu } from "@/components/layout/moreMenu";
import { PageHeader } from "@/components/shared/pageHeader";

export const metadata: Metadata = { title: "Mais" };

// A tela só é montada depois do login confirmado (PanelShell)
export const instant = false;

export default function MorePage() {
  return (
    <>
      <PageHeader title="Mais" />
      <MoreMenu />
    </>
  );
}
