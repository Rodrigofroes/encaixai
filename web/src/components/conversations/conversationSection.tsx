"use client";

import { MessageCircleIcon } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { ConversationList } from "@/components/conversations/conversationList";
import { OpenConversation } from "@/components/conversations/openConversation";
import { FilterTabs } from "@/components/shared/filterTabs";
import { PageHeader } from "@/components/shared/pageHeader";
import { EmptyState } from "@/components/shared/states";
import { useConversations } from "@/hooks/useConversation";
import type { ConversationFilter } from "@/types/entities/conversationEntity";
import { cn } from "cn";

const FILTERS = { all: "Todas", paused: "Paradas", blocked: "Barradas" };

export function ConversationSection() {
  const router = useRouter();
  const list = useConversations();
  // Na URL, o botão Voltar do celular fecha a conversa em vez de sair da tela
  const id = useSearchParams().get("conversa");

  const open = (next: string) => {
    if (next !== id) router.push(`/conversas?conversa=${next}`, { scroll: false });
  };

  return (
    <>
      <div className={cn(id && "max-lg:hidden")}>
        <PageHeader title="Conversas" description="Pare o agente quando quiser responder pelo celular.">
          <FilterTabs
            label="Filtrar conversas"
            options={FILTERS}
            value={list.filter ?? "all"}
            onValueChange={(value) => list.setFilter(value === "all" ? undefined : (value as ConversationFilter))}
          />
        </PageHeader>
      </div>

      {/* A altura vem do espaço que sobra na tela: a lista e as mensagens rolam por dentro */}
      <div className={cn("relative flex-1", id ? "min-h-120" : "lg:min-h-120")}>
        <div
          className={cn(
            "grid gap-5 lg:absolute lg:inset-0 lg:grid-cols-[18rem_1fr] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[21rem_1fr_16rem]",
            id && "max-lg:absolute max-lg:inset-0 max-lg:grid-rows-[minmax(0,1fr)]",
          )}
        >
          <ConversationList
            list={list}
            selectedId={id}
            onOpen={open}
            className={cn("min-h-0", id && "max-lg:hidden")}
          />
          {id ? (
            <OpenConversation
              key={id}
              id={id}
              onClose={() => router.push("/conversas", { scroll: false })}
              onAgentChange={list.setAgent}
            />
          ) : (
            <div className="flex max-lg:hidden xl:col-span-2">
              <EmptyState
                icon={MessageCircleIcon}
                title="Escolha uma conversa"
                description="As mensagens e os agendamentos do cliente aparecem aqui."
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
