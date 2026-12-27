"use client";

import { useEffect, useEffectEvent } from "react";

interface PollingOptions {
  enabled?: boolean;
  /** `false` quando outra parte da tela já fez o primeiro pedido. */
  immediate?: boolean;
}

/** Repete `task` a cada `interval`, sem sobrepor pedidos e parado com a aba escondida. */
export function usePolling(
  task: () => Promise<unknown>,
  interval: number,
  { enabled = true, immediate = true }: PollingOptions = {},
) {
  const run = useEffectEvent(task);

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let stopped = false;

    const tick = async () => {
      clearTimeout(timer);
      if (running || stopped || document.hidden) return;
      running = true;
      try {
        await run();
      } finally {
        running = false;
        if (!stopped) timer = setTimeout(tick, interval);
      }
    };
    const onVisible = () => void tick();

    if (immediate) void tick();
    else timer = setTimeout(tick, interval);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [interval, enabled, immediate]);
}
