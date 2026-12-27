export interface PageMeta {
  total: number;
  page?: number;
  per_page?: number;
  total_pages?: number;
}

export interface ApiSuccess<T, M = PageMeta | undefined> {
  success: true;
  data: T;
  meta: M;
}

export interface ApiFailure {
  success: false;
  /** Código da API (`conflict`, `rate_limited`...) ou `unavailable` quando não houve resposta. */
  code: string;
  /** Mensagem pronta para mostrar. */
  details: string;
  /** Erros por campo, com o nome que a API usa. */
  fields: Record<string, string>;
  /** Segundos até poder tentar de novo. */
  retryAfter?: number;
}

export type ApiResponse<T, M = PageMeta | undefined> = ApiSuccess<T, M> | ApiFailure;
