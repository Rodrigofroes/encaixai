"use client";

import { MicIcon } from "lucide-react";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { Marker, MarkerContent } from "@/components/ui/marker";
import { Message, MessageContent } from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Spinner } from "@/components/ui/spinner";
import { formatDay, formatTime } from "@/lib/format";
import { AUTHOR_LABEL, messageText, type ConversationMessage } from "@/types/entities/conversationEntity";

const BUBBLE = { customer: "secondary", agent: "highlight", team: "info" } as const;
/** Distância do topo, em pixels, que já busca as anteriores. */
const NEAR_TOP = 160;

function MessageBubble({ message }: { message: ConversationMessage }) {
  const { author, type, status, text } = message;
  const align = author === "customer" ? "start" : "end";
  const notes = [
    formatTime(message.sent_at),
    AUTHOR_LABEL[author],
    type === "audio" && text && "áudio transcrito",
    author !== "customer" && status === "failed" && "não enviada",
    author !== "customer" && status === "processing" && "enviando",
  ].filter(Boolean);
  return (
    <Message align={align}>
      <MessageContent>
        <Bubble variant={BUBBLE[author]} align={align}>
          <BubbleContent>
            {type === "audio" && <MicIcon aria-hidden className="mr-1.5 inline size-4.5 align-text-bottom" />}
            {text ?? <em>{messageText(message)}</em>}
            <span className="mt-1 block text-xs">{notes.join(" · ")}</span>
          </BubbleContent>
        </Bubble>
      </MessageContent>
    </Message>
  );
}

function Divider({ children }: { children: React.ReactNode }) {
  return (
    <Marker variant="separator" className="py-1">
      <MarkerContent>{children}</MarkerContent>
    </Marker>
  );
}

interface MessageThreadProps {
  messages: ConversationMessage[];
  pausedAt: string | null;
  hasOlder: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
}

export function MessageThread({ messages, pausedAt, hasOlder, loadingOlder, onLoadOlder }: MessageThreadProps) {
  // Primeira mensagem depois da parada; sem nenhuma, o aviso vai no fim
  const pausedIndex = pausedAt ? messages.findIndex(({ sent_at }) => Date.parse(sent_at) > Date.parse(pausedAt)) : -1;
  const pausedNote = pausedAt && <Divider>Agente parado às {formatTime(pausedAt)}</Divider>;

  return (
    <MessageScrollerProvider autoScroll defaultScrollPosition="end">
      <MessageScroller>
        <MessageScrollerViewport
          aria-label="Mensagens"
          preserveScrollOnPrepend
          onScroll={(event) => {
            if (hasOlder && event.currentTarget.scrollTop < NEAR_TOP) onLoadOlder();
          }}
        >
          <MessageScrollerContent className="justify-end px-5 py-4 sm:px-6">
            {hasOlder && (
              <Button variant="ghost" size="sm" className="self-center" disabled={loadingOlder} onClick={onLoadOlder}>
                {loadingOlder && <Spinner data-icon="inline-start" />}
                Mensagens anteriores
              </Button>
            )}
            {messages.map((message, index) => {
              const day = formatDay(message.sent_at);
              const newDay = index === 0 || formatDay(messages[index - 1].sent_at) !== day;
              return (
                <MessageScrollerItem key={message.id} messageId={message.id} className="flex flex-col gap-3">
                  {newDay && <Divider>{day}</Divider>}
                  {index === pausedIndex && pausedNote}
                  <MessageBubble message={message} />
                </MessageScrollerItem>
              );
            })}
            {pausedIndex === -1 && pausedNote}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton size="icon" />
      </MessageScroller>
    </MessageScrollerProvider>
  );
}
