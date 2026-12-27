"use client";

import { ArrowLeftIcon, InfoIcon, PauseIcon, PlayIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";
import { ConversationDetails } from "@/components/conversations/conversationDetails";
import { MessageThread } from "@/components/conversations/messageThread";
import { ErrorState } from "@/components/shared/states";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useConversation } from "@/hooks/useConversation";
import { contactName, formatMoment, formatPhone, initials } from "@/lib/format";
import type { AgentState } from "@/types/entities/conversationEntity";

interface OpenConversationProps {
  id: string;
  onClose: () => void;
  onAgentChange: (id: string, agent: AgentState) => void;
}

export function OpenConversation({ id, onClose, onAgentChange }: OpenConversationProps) {
  const { conversation, error, retry, messages, changing, setAgentActive } = useConversation(id, onAgentChange);
  const [showDetails, setShowDetails] = useState(false);

  const backButton = (
    <Button variant="secondary" size="icon-sm" className="lg:hidden" aria-label="Voltar para a lista" onClick={onClose}>
      <ArrowLeftIcon />
    </Button>
  );

  if (!conversation || !messages.messages) {
    return (
      <div className="flex min-w-0 flex-col gap-4 xl:col-span-2">
        {backButton}
        {error ? (
          <ErrorState message={error} onRetry={retry} />
        ) : (
          <Card role="status" className="flex-1 px-6">
            <span className="sr-only">Carregando a conversa</span>
            <Skeleton aria-hidden className="h-13" />
            <Skeleton aria-hidden className="mt-auto h-20 w-2/3 rounded-2xl" />
            <Skeleton aria-hidden className="h-20 w-2/3 self-end rounded-2xl" />
          </Card>
        )}
      </div>
    );
  }

  const { agent } = conversation;
  const name = contactName(conversation);
  const agentButton = (className: string) => (
    <Button
      variant={agent.active ? "secondary" : "default"}
      className={className}
      disabled={changing}
      onClick={() => void setAgentActive(!agent.active)}
    >
      {agent.active ? <PauseIcon data-icon="inline-start" /> : <PlayIcon data-icon="inline-start" />}
      {agent.active ? "Parar agente" : "Voltar agente"}
    </Button>
  );

  return (
    <>
      <section aria-label={`Conversa com ${name}`} className="flex min-h-0 min-w-0">
        <Card className="min-w-0 flex-1 gap-0 py-0">
          <div className="flex items-center gap-3 p-4 sm:gap-4 sm:px-6 sm:py-5">
            {backButton}
            <Avatar className="size-12" aria-hidden>
              <AvatarFallback>{initials(conversation.name ?? "") || "?"}</AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-1 flex-col">
              <h2 className="truncate text-lg font-semibold">{name}</h2>
              <p className="truncate text-sm text-muted-foreground">{formatPhone(conversation.phone)}</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="xl:hidden"
              aria-label="Agendamentos e cliente"
              onClick={() => setShowDetails(true)}
            >
              <InfoIcon />
            </Button>
            {agentButton("max-xl:hidden")}
          </div>
          <Separator />
          {!agent.active && (
            <div className="px-4 pt-4 sm:px-6">
              <Alert variant="warning" role="status">
                <TriangleAlertIcon aria-hidden />
                <AlertTitle>O agente está parado nesta conversa</AlertTitle>
                <AlertDescription>
                  Responda pelo WhatsApp do celular.
                  {agent.paused_at &&
                    ` Parado${agent.paused_by ? ` por ${agent.paused_by}` : ""}: ${formatMoment(agent.paused_at).toLowerCase()}.`}
                </AlertDescription>
              </Alert>
            </div>
          )}
          {error && (
            <p role="alert" className="px-6 pt-4 text-sm text-destructive">
              A conversa não está atualizando. Tentando de novo.
            </p>
          )}
          <div className="min-h-0 flex-1">
            <MessageThread
              messages={messages.messages}
              pausedAt={agent.paused_at}
              hasOlder={messages.hasOlder}
              loadingOlder={messages.loadingOlder}
              onLoadOlder={() => void messages.loadOlder()}
            />
          </div>
          <div className="p-4 xl:hidden">{agentButton("w-full")}</div>
        </Card>
      </section>
      <aside aria-label="Agendamentos e cliente" className="flex min-h-0 flex-col gap-5 overflow-y-auto max-xl:hidden">
        <ConversationDetails conversation={conversation} />
      </aside>
      <Sheet open={showDetails} onOpenChange={setShowDetails}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{name}</SheetTitle>
          </SheetHeader>
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 pb-6">
            <ConversationDetails conversation={conversation} />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
