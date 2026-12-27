export const WHATSAPP_STATUS = ["disconnected", "waiting", "connected"] as const;
export type WhatsappStatus = (typeof WHATSAPP_STATUS)[number];

/** O QR Code e o código valem como senha: só na tela, nunca em log, URL, armazenamento ou Zustand. */
export interface WhatsappConnection {
  status: WhatsappStatus;
  /** Nome do perfil conectado. */
  name: string | null;
  /** Imagem em `data:`. `null` em `waiting`: ainda gerando. */
  qr_code: string | null;
  /** "ABCD-1234". `null` com número enviado: o código falhou, e o QR Code continua valendo. */
  pairing_code: string | null;
  expires_at: string | null;
}
