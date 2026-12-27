import type { Metadata } from "next";
import { Suspense } from "react";
import { ConversationSection } from "@/components/conversations/conversationSection";

export const metadata: Metadata = { title: "Conversas" };

// A tela só é montada depois do login confirmado (PanelShell)
export const instant = false;

export default function ConversationsPage() {
  // A conversa aberta vem da URL, que só existe no navegador
  return (
    <Suspense>
      <ConversationSection />
    </Suspense>
  );
}
