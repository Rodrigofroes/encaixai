"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ApiResponse, PageMeta } from "@/types/api";

interface ResourceState<T> {
  data: T | null;
  meta?: PageMeta;
  error: string | null;
}

/**
 * Carrega ao abrir a tela e ao voltar para ela. `load` precisa ser estável: quando muda, carrega de novo.
 * Com dados na tela, uma falha não os apaga: `reload` devolve `false`.
 */
export function useResource<T>(load: () => Promise<ApiResponse<T>>) {
  const [state, setState] = useState<ResourceState<T>>({ data: null, error: null });
  const latest = useRef(0);

  const reload = useCallback(async (): Promise<boolean> => {
    const turn = ++latest.current;
    const result = await load();
    // Uma resposta atrasada não pode cobrir a mais nova
    if (turn !== latest.current) return result.success;
    if (result.success) setState({ data: result.data, meta: result.meta, error: null });
    else setState((previous) => ({ ...previous, error: result.details }));
    return result.success;
  }, [load]);

  useEffect(() => {
    // `reload` só altera o estado depois da resposta
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
    const turns = latest;
    return () => {
      turns.current++;
    };
  }, [reload]);

  /** Muda os dados na hora. Um pedido em andamento é descartado, para não desfazer a mudança. */
  const change = useCallback((next: (data: T) => T) => {
    latest.current++;
    setState((previous) => (previous.data === null ? previous : { ...previous, data: next(previous.data) }));
  }, []);

  const retry = () => {
    setState((previous) => ({ ...previous, error: null }));
    void reload();
  };

  return { ...state, reload, retry, change };
}
