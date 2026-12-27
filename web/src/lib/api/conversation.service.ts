import { request } from "@/lib/api/client";
import type { Conversation, ConversationDetail, ConversationFilter, ConversationMessage } from "@/types/entities/conversationEntity";

export const MESSAGES_PER_PAGE = 50;

interface ConversationQuery {
  page: number;
  q?: string;
  filter?: ConversationFilter;
}

export const conversationService = {
  list: (params: ConversationQuery) => request<Conversation[]>({ url: "/conversations", params }),
  get: (id: string) => request<ConversationDetail>({ url: `/conversations/${id}` }),
  /** Da mais nova para a mais antiga. */
  messages: (id: string, page: number) =>
    request<ConversationMessage[]>({
      url: `/conversations/${id}/messages`,
      params: { page, per_page: MESSAGES_PER_PAGE },
    }),
  setAgent: (id: string, active: boolean) =>
    request<ConversationDetail>({ method: "PATCH", url: `/conversations/${id}`, data: { agent_active: active } }),
};
