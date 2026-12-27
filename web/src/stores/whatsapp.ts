import { create } from "zustand";
import type { WhatsappStatus } from "@/types/entities/whatsappEntity";

interface WhatsappState {
  /** `null` até a primeira resposta. */
  status: WhatsappStatus | null;
  setStatus: (status: WhatsappStatus) => void;
}

/** Só a situação da conexão. O QR Code e o código nunca entram aqui. */
export const useWhatsapp = create<WhatsappState>((set) => ({
  status: null,
  setStatus: (status) => set({ status }),
}));
