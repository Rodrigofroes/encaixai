export const DOCUMENT_STATUS = ["pending", "processing", "ready", "failed"] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUS)[number];

export interface KnowledgeDocument {
  id: string;
  filename: string;
  size_bytes: number;
  status: DocumentStatus;
  error: string | null;
  created_at: string;
  updated_at: string;
}

export interface KnowledgeDocumentDetail extends KnowledgeDocument {
  /** Quantos trechos o agente consulta. A API não devolve o texto. */
  chunks: number;
}

/** Ainda vai mudar sozinho. */
export const isIndexing = ({ status }: KnowledgeDocument) => status === "pending" || status === "processing";

/** A API grava "ValueError: motivo": o tipo do erro não ajuda quem usa o painel. */
export const failureReason = ({ error }: KnowledgeDocument) =>
  error?.replace(/^[\w.]+: /, "").trim() || "Não foi possível ler o arquivo";
