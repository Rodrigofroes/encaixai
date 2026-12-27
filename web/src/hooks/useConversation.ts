"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { useDebounced } from "@/hooks/useDebounced";
import { usePolling } from "@/hooks/usePolling";
import { useResource } from "@/hooks/useResource";
import { conversationService, MESSAGES_PER_PAGE } from "@/lib/api/conversation.service";
import { mergeNewest, mergeOlder } from "@/lib/messages";
import { useSession } from "@/stores/session";
import type { AgentState, ConversationFilter, ConversationMessage } from "@/types/entities/conversationEntity";

const LIST_INTERVAL = 15_000;
const OPEN_INTERVAL = 5_000;

export function useConversations() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ConversationFilter>();
  const [page, setPage] = useState(1);
  const q = useDebounced(search).trim();

  const load = useCallback(
    () => conversationService.list({ page, q: q || undefined, filter }),
    [page, q, filter],
  );
  const { data: conversations, meta, error, reload, retry, change } = useResource(load);
  usePolling(reload, LIST_INTERVAL, { immediate: false });

  const setAgent = (id: string, agent: AgentState) =>
    change((list) => list.map((item) => (item.id === id ? { ...item, agent } : item)));

  return {
    conversations,
    meta,
    error,
    retry,
    reload,
    setAgent,
    page,
    setPage,
    search,
    setSearch: (text: string) => {
      setSearch(text);
      setPage(1);
    },
    filter,
    setFilter: (next?: ConversationFilter) => {
      setFilter(next);
      setPage(1);
    },
    searching: !!q || !!filter,
  };
}

interface Messages {
  items: ConversationMessage[] | null;
  total: number;
  error: string | null;
}

function useMessages(id: string) {
  const [state, setState] = useState<Messages>({ items: null, total: 0, error: null });
  const [loadingOlder, setLoadingOlder] = useState(false);
  const busy = useRef(false);

  const refresh = async () => {
    const result = await conversationService.messages(id, 1);
    if (!result.success) return setState((previous) => ({ ...previous, error: result.details }));
    setState((previous) => ({
      items: mergeNewest(previous.items ?? [], result.data) ?? result.data.toReversed(),
      total: result.meta?.total ?? result.data.length,
      error: null,
    }));
  };
  usePolling(refresh, OPEN_INTERVAL);

  const count = state.items?.length ?? 0;
  const hasOlder = count > 0 && count < state.total;

  const loadOlder = async () => {
    // Dois eventos de rolagem seguidos pediriam a mesma página
    if (!hasOlder || busy.current) return;
    busy.current = true;
    setLoadingOlder(true);
    // Mensagens novas empurram as antigas: a página pode repetir algumas, e nunca pula nenhuma
    const result = await conversationService.messages(id, Math.floor(count / MESSAGES_PER_PAGE) + 1);
    if (result.success) {
      setState((previous) => ({ ...previous, items: mergeOlder(previous.items ?? [], result.data) }));
    } else toast.error("Não foi possível carregar as mensagens anteriores", { description: result.details });
    setLoadingOlder(false);
    busy.current = false;
  };

  return { messages: state.items, error: state.error, refresh, hasOlder, loadingOlder, loadOlder };
}

/** Uma conversa aberta. `onAgentChange` mantém a lista igual, na hora e quando desfaz. */
export function useConversation(id: string, onAgentChange: (id: string, agent: AgentState) => void) {
  const me = useSession((state) => state.user);
  const [changing, setChanging] = useState(false);
  const { data: conversation, error, reload, retry, change } = useResource(
    useCallback(() => conversationService.get(id), [id]),
  );
  usePolling(reload, OPEN_INTERVAL, { enabled: !changing, immediate: false });
  const messages = useMessages(id);

  const setAgentActive = async (active: boolean): Promise<boolean> => {
    if (!conversation || changing) return false;
    const before = conversation.agent;
    const show = (agent: AgentState) => {
      change((current) => ({ ...current, agent }));
      onAgentChange(id, agent);
    };
    setChanging(true);
    show(
      active
        ? { active, paused_at: null, paused_by: null }
        : { active, paused_at: new Date().toISOString(), paused_by: me?.name ?? null },
    );
    const result = await conversationService.setAgent(id, active);
    show(result.success ? result.data.agent : before);
    setChanging(false);
    if (result.success) toast.success(active ? "O agente voltou a responder" : "O agente parou nesta conversa");
    else {
      toast.error(active ? "Não foi possível voltar o agente" : "Não foi possível parar o agente", {
        description: result.details,
      });
    }
    return result.success;
  };

  return {
    conversation,
    error: error ?? messages.error,
    retry: () => {
      retry();
      void messages.refresh();
    },
    messages,
    changing,
    setAgentActive,
  };
}
