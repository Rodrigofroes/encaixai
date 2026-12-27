import { request } from "@/lib/api/client";
import type { ApiResponse } from "@/types/api";
import type { WhatsappConnection, WhatsappStatus } from "@/types/entities/whatsappEntity";

export const whatsappService = {
  /** Só a situação, para o aviso do painel: descarta o QR Code e o código. */
  async status(): Promise<ApiResponse<WhatsappStatus>> {
    const result = await request<WhatsappConnection>({ url: "/whatsapp" });
    return result.success ? { ...result, data: result.data.status } : result;
  },
  get: () => request<WhatsappConnection>({ url: "/whatsapp" }),
  /** Sem número, vem só o QR Code. */
  connect: (phone?: string) =>
    request<WhatsappConnection>({ method: "POST", url: "/whatsapp/connection", data: phone ? { phone } : {} }),
  disconnect: () => request<void>({ method: "DELETE", url: "/whatsapp/connection" }),
};
