"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { usePolling } from "@/hooks/usePolling";
import { whatsappService } from "@/lib/api/whatsapp.service";
import { connectionSchema, type ConnectionFields, type ConnectionValues } from "@/lib/validations/whatsapp";
import { useWhatsapp } from "@/stores/whatsapp";
import type { WhatsappConnection } from "@/types/entities/whatsappEntity";

const WAITING_INTERVAL = 3_000;
const IDLE_INTERVAL = 30_000;

/** Segundos até `expiresAt`, atualizados a cada segundo. */
export function useSecondsLeft(expiresAt: string | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!expiresAt) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);
  return expiresAt ? Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000)) : null;
}

/** Tudo aqui vive só na memória da tela, inclusive o QR Code e o código. */
export function useWhatsappConnection() {
  const setStatus = useWhatsapp((state) => state.setStatus);
  const [connection, setConnection] = useState<WhatsappConnection | null>(null);
  const [phone, setPhone] = useState<string>();
  const [connecting, setConnecting] = useState(false);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Muda a cada ação: respostas de antes dela são descartadas. */
  const turn = useRef(0);
  const form = useForm<ConnectionFields, unknown, ConnectionValues>({
    resolver: zodResolver(connectionSchema),
    defaultValues: { phone: "" },
  });
  const waiting = connection?.status === "waiting";

  const show = (next: WhatsappConnection) => {
    setConnection(next);
    setStatus(next.status);
    setError(null);
  };

  const refresh = async () => {
    const current = turn.current;
    const result = await whatsappService.get();
    if (current !== turn.current) return;
    if (!result.success) return setError(result.details);
    if (waiting && result.data.status === "disconnected") setExpired(true);
    if (waiting && result.data.status === "connected") toast.success("WhatsApp conectado");
    if (result.data.status !== "disconnected") setExpired(false);
    show(result.data);
  };

  // Durante o pedido de conexão a API responde "waiting" vazio, o que apagaria o QR Code da tela
  usePolling(refresh, waiting ? WAITING_INTERVAL : IDLE_INTERVAL, { enabled: !connecting });

  const connect = async (number?: string): Promise<boolean> => {
    const current = ++turn.current;
    setPhone(number);
    setConnecting(true);
    setExpired(false);
    setError(null);
    const result = await whatsappService.connect(number);
    // Cancelado enquanto gerava
    if (current !== turn.current) return false;
    setConnecting(false);
    if (result.success) show(result.data);
    else if (result.fields.phone) form.setError("phone", { message: result.fields.phone });
    // `conflict`: alguém já conectou. A consulta que volta agora mostra a situação certa
    else if (result.code !== "conflict") setError(result.details);
    return result.success;
  };

  const disconnect = async (): Promise<boolean> => {
    turn.current++;
    const wasConnected = connection?.status === "connected";
    const result = await whatsappService.disconnect();
    turn.current++;
    setConnecting(false);
    if (!result.success) {
      toast.error(wasConnected ? "Não foi possível desconectar" : "Não foi possível cancelar", {
        description: result.details,
      });
      return false;
    }
    setExpired(false);
    show({ status: "disconnected", name: null, qr_code: null, pairing_code: null, expires_at: null });
    if (wasConnected) toast.success("WhatsApp desconectado");
    return true;
  };

  return { connection, phone, connecting, expired, error, form, connect, disconnect, refresh };
}
