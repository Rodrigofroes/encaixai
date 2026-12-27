"use client";

import { useCallback, useEffect, useState } from "react";
import { hardRedirect } from "@/lib/browser";
import { loginUrl } from "@/lib/redirect";
import { authService } from "@/lib/api/auth.service";
import { setSessionExpiredHandler } from "@/lib/api/client";
import { useSession } from "@/stores/session";

/** Descobre quem está logado e leva ao login quando não há sessão. */
export function useSessionGate() {
  const { user, setUser } = useSession();
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await authService.me();
    if (result.success) setUser(result.data);
    else if (result.code === "unauthorized") hardRedirect(loginUrl());
    else setError(result.details);
  }, [setUser]);

  useEffect(() => {
    // `load` só altera o estado depois da resposta
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!user) void load();
  }, [user, load]);

  useEffect(() => {
    if (!user) return;
    setSessionExpiredHandler(() => hardRedirect(loginUrl({ expired: true })));
    return () => setSessionExpiredHandler(null);
  }, [user]);

  useEffect(() => {
    // Botão Voltar depois de sair: o navegador pode restaurar a página inteira da memória
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const retry = () => {
    setError(null);
    void load();
  };

  return { user, error, retry };
}
