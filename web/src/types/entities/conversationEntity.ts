export type MessageAuthor = "customer" | "agent" | "team";
export const AUTHOR_LABEL: Record<MessageAuthor, string> = {
  customer: "Cliente",
  agent: "Agente",
  team: "Equipe, pelo celular",
};

export interface ConversationMessage {
  id: string;
  author: MessageAuthor;
  type: "text" | "audio" | "image" | "document" | "other";
  /** Texto ou transcrição do áudio. `null`: mídia sem texto. */
  text: string | null;
  status: "received" | "processing" | "processed" | "sent" | "failed" | "ignored";
  sent_at: string;
}

export interface AgentState {
  active: boolean;
  paused_at: string | null;
  paused_by: string | null;
}

export interface ConversationContact {
  id: string;
  name: string | null;
  phone: string;
  agent: AgentState;
}

export interface Conversation extends ConversationContact {
  last_message: ConversationMessage;
}

export interface ConversationAppointment {
  id: string;
  service: string;
  starts_at: string;
  ends_at: string;
  /** Quando o horário é para outra pessoa. */
  attendee_name: string | null;
  sync_status: "pending" | "synced" | "failed";
}

export interface ConversationDetail extends ConversationContact {
  created_at: string;
  appointments: ConversationAppointment[];
}

export type ConversationFilter = "paused" | "blocked";

const MEDIA_LABEL = { text: "Mensagem sem texto", audio: "Áudio", image: "Imagem", document: "Documento", other: "Outro tipo de mensagem" };

export const messageText = ({ text, type }: ConversationMessage) => text ?? MEDIA_LABEL[type];
