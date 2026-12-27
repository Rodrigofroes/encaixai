import { cva } from "class-variance-authority";
import { HandIcon, SearchIcon } from "lucide-react";
import { TextField } from "@/components/shared/fields";
import { Pager } from "@/components/shared/pager";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { useConversations } from "@/hooks/useConversation";
import { contactName, formatDay, formatTime, initials } from "@/lib/format";
import { messageText, type Conversation } from "@/types/entities/conversationEntity";

const itemVariants = cva(
  "flex w-full items-center gap-4 rounded-xl p-3.5 text-left text-base transition-colors outline-none hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring/50",
  { variants: { selected: { true: "bg-secondary", false: "" } } },
);

function ConversationItem({ item, selected, onOpen }: { item: Conversation; selected: boolean; onOpen: () => void }) {
  const { sent_at } = item.last_message;
  const day = formatDay(sent_at);
  return (
    <button type="button" aria-current={selected || undefined} className={itemVariants({ selected })} onClick={onOpen}>
      <Avatar className="size-12" aria-hidden>
        <AvatarFallback>{initials(item.name ?? "") || "?"}</AvatarFallback>
      </Avatar>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline gap-3">
          <span className="min-w-0 flex-1 truncate font-medium">{contactName(item)}</span>
          <span className="text-xs text-muted-foreground">{day === "Hoje" ? formatTime(sent_at) : day}</span>
        </span>
        <span className="truncate text-sm text-muted-foreground">{messageText(item.last_message)}</span>
      </span>
      {!item.agent.active && (
        <span className="text-warning">
          <HandIcon aria-hidden className="size-5" />
          <span className="sr-only">Agente parado</span>
        </span>
      )}
    </button>
  );
}

interface ConversationListProps {
  list: ReturnType<typeof useConversations>;
  selectedId: string | null;
  onOpen: (id: string) => void;
  className?: string;
}

export function ConversationList({ list, selectedId, onOpen, className }: ConversationListProps) {
  const { conversations, error, retry } = list;
  return (
    <Card size="sm" className={className}>
      <CardContent className="flex min-h-0 flex-1 flex-col gap-4 px-4">
        <TextField
          label="Buscar"
          icon={SearchIcon}
          type="search"
          autoComplete="off"
          maxLength={100}
          placeholder="Nome ou telefone"
          value={list.search}
          onChange={(event) => list.setSearch(event.target.value)}
        />
        {error && (
          <div role="alert" className="flex flex-col items-start gap-3 text-sm text-destructive">
            {conversations ? "A lista não está atualizando." : error}
            {!conversations && (
              <Button variant="secondary" size="sm" onClick={retry}>
                Tentar de novo
              </Button>
            )}
          </div>
        )}
        {!conversations && !error && (
          <div role="status" className="flex flex-col gap-3">
            <span className="sr-only">Carregando</span>
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} aria-hidden className="h-19 rounded-xl" />
            ))}
          </div>
        )}
        {conversations && !conversations.length && (
          <p role="status" className="py-6 text-center text-muted-foreground">
            {list.searching ? "Nenhuma conversa encontrada." : "Nenhuma conversa ainda. Elas aparecem quando um cliente escreve."}
          </p>
        )}
        {!!conversations?.length && (
          <ul aria-label="Conversas" className="-m-1 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-1">
            {conversations.map((item) => (
              <li key={item.id}>
                <ConversationItem item={item} selected={item.id === selectedId} onOpen={() => onOpen(item.id)} />
              </li>
            ))}
          </ul>
        )}
        <Pager meta={list.meta} page={list.page} onPageChange={list.setPage} />
      </CardContent>
    </Card>
  );
}
