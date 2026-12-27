"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { usePolling } from "@/hooks/usePolling";
import { useResource } from "@/hooks/useResource";
import { documentService } from "@/lib/api/document.service";
import { documentProblem, storedName } from "@/lib/validations/document";
import { isIndexing, type DocumentStatus, type KnowledgeDocument } from "@/types/entities/documentEntity";

const INDEXING_INTERVAL = 3_000;

export function useDocuments(status?: DocumentStatus) {
  const [page, setPage] = useState(1);
  const load = useCallback(() => documentService.list({ page, status }), [page, status]);
  const { data: documents, meta, error, reload, retry } = useResource(load);

  // A indexação é feita pelo worker: só dá para saber perguntando
  usePolling(reload, INDEXING_INTERVAL, { enabled: !!documents?.some(isIndexing), immediate: false });

  const remove = async (document: KnowledgeDocument): Promise<boolean> => {
    const result = await documentService.remove(document.id);
    const gone = result.success || result.code === "not_found";
    if (gone) {
      toast.success(`${document.filename} foi excluído`);
      // Era o último da página: ela deixou de existir
      if (documents?.length === 1 && page > 1) setPage(page - 1);
      else await reload();
    } else toast.error("Não foi possível excluir", { description: result.details });
    return gone;
  };

  return { documents, meta, page, setPage, error, retry, reload, remove };
}

/** Confere, pergunta antes de substituir e envia. */
export function useDocumentUpload(onUploaded: () => void) {
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** Já existe um arquivo com esse nome: espera a confirmação. */
  const [replacement, setReplacement] = useState<File | null>(null);

  const send = async (file: File): Promise<void> => {
    setUploading(true);
    const result = await documentService.upload(file);
    setUploading(false);
    if (result.success) {
      if (result.data.status === "ready") toast.success(`${result.data.filename} já estava atualizado`);
      else toast.success(`${result.data.filename} foi enviado`, { description: "Em instantes o agente passa a usar." });
      onUploaded();
      return;
    }
    setProblem(result.fields.file ?? result.details);
    // Sem a fila, a API grava o arquivo e não responde a tempo: a lista mostra se ele entrou
    if (result.code === "unavailable") onUploaded();
  };

  const choose = async (files: File[]) => {
    if (!files.length || uploading) return;
    const [file] = files;
    const reason = files.length > 1 ? "Envie um arquivo por vez" : documentProblem(file);
    setProblem(reason);
    if (reason) return;
    setUploading(true);
    const existing = await documentService.exists(storedName(file));
    setUploading(false);
    if (!existing.success) setProblem(existing.details);
    else if (existing.data) setReplacement(file);
    else await send(file);
  };

  const replace = async (): Promise<boolean> => {
    if (!replacement) return false;
    // Fecha já: o andamento e o motivo de uma falha aparecem na área de envio
    void send(replacement);
    return true;
  };

  return { choose, uploading, problem, replacement, replace, cancelReplacement: () => setReplacement(null) };
}
