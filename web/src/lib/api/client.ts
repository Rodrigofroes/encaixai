import axios, { AxiosError, type AxiosRequestConfig, type InternalAxiosRequestConfig } from "axios";
import type { ApiFailure, ApiResponse, PageMeta } from "@/types/api";

type SessionConfig = InternalAxiosRequestConfig & { startedAt?: number; retried?: boolean };

// Nestas rotas, 401 é a resposta final: renovar a sessão não ajudaria
const NO_REFRESH = ["/auth/login", "/auth/refresh", "/auth/logout"];

export const http = axios.create({ baseURL: "/api/v1", timeout: 65_000 });

let refreshing: Promise<void> | null = null;
let refreshedAt = 0;
let onSessionExpired: (() => void) | null = null;

/** Chamado quando a renovação é recusada com alguém logado. */
export function setSessionExpiredHandler(handler: (() => void) | null) {
  onSessionExpired = handler;
}

/** Uma renovação por vez: os pedidos que falham juntos esperam a mesma. */
function refresh(): Promise<void> {
  refreshing ??= http
    .post("/auth/refresh")
    .then(() => {
      refreshedAt = performance.now();
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

http.interceptors.request.use((config: SessionConfig) => {
  config.startedAt = performance.now();
  return config;
});

http.interceptors.response.use(undefined, async (error: AxiosError) => {
  const config = error.config as SessionConfig | undefined;
  if (error.response?.status !== 401 || !config || config.retried || NO_REFRESH.includes(config.url ?? "")) {
    throw error;
  }
  // Pedido feito antes da última renovação: os cookies já são novos, basta repetir
  if ((config.startedAt ?? 0) >= refreshedAt) {
    try {
      await refresh();
    } catch (reason) {
      if (axios.isAxiosError(reason) && reason.response?.status === 401) onSessionExpired?.();
      throw reason;
    }
  }
  config.retried = true;
  return http.request(config);
});

interface ErrorBody {
  error?: { code?: string; message?: string; details?: { field: string; message: string }[] };
}

export function toFailure(reason: unknown): ApiFailure {
  const response = axios.isAxiosError<ErrorBody>(reason) ? reason.response : undefined;
  const error = response?.data?.error;
  const retryAfter = Number(response?.headers["retry-after"]);
  return {
    success: false,
    code: error?.code ?? "unavailable",
    details: error?.message ?? "Não foi possível falar com o servidor. Tente de novo em instantes.",
    fields: Object.fromEntries((error?.details ?? []).map(({ field, message }) => [field, message])),
    ...(retryAfter > 0 && { retryAfter }),
  };
}

/** Base dos services: nunca lança erro. */
export async function request<T, M = PageMeta | undefined>(config: AxiosRequestConfig): Promise<ApiResponse<T, M>> {
  try {
    const { data } = await http.request<{ data: T; meta: M } | "">(config);
    // 204 vem sem corpo
    const body = data || { data: undefined as T, meta: undefined as M };
    return { success: true, data: body.data, meta: body.meta };
  } catch (reason) {
    return toFailure(reason);
  }
}
