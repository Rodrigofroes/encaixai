import { request } from "@/lib/api/client";
import type { ApiResponse } from "@/types/api";
import type { DocumentStatus, KnowledgeDocument, KnowledgeDocumentDetail } from "@/types/entities/documentEntity";

interface DocumentQuery {
  page: number;
  status?: DocumentStatus;
  per_page?: number;
}

export const documentService = {
  list: (params: DocumentQuery) => request<KnowledgeDocument[]>({ url: "/documents", params }),
  get: (id: string) => request<KnowledgeDocumentDetail>({ url: `/documents/${id}` }),
  upload: (file: File) => {
    const data = new FormData();
    data.append("file", file);
    return request<KnowledgeDocument>({ method: "POST", url: "/documents", data });
  },
  remove: (id: string) => request<void>({ method: "DELETE", url: `/documents/${id}` }),

  /** A API não filtra por nome: percorre as páginas até achar. */
  async exists(filename: string): Promise<ApiResponse<boolean>> {
    for (let page = 1; ; page++) {
      const result = await documentService.list({ page, per_page: 100 });
      if (!result.success) return result;
      const found = result.data.some((document) => document.filename === filename);
      if (found || page >= (result.meta?.total_pages ?? 1)) return { ...result, data: found };
    }
  },
};
