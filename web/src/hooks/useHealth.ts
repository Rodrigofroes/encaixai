"use client";

import { useState } from "react";
import { usePolling } from "@/hooks/usePolling";
import { healthService } from "@/lib/api/health.service";
import type { HealthReport } from "@/types/entities/healthEntity";

interface HealthState {
  /** `null`: a API não respondeu. */
  report: HealthReport | null;
  checkedAt: string;
}

export function useHealth() {
  const [state, setState] = useState<HealthState | null>(null);
  const [checking, setChecking] = useState(false);

  const check = async () => {
    const result = await healthService.ready();
    setState({ report: result.success ? result.data : null, checkedAt: new Date().toISOString() });
  };

  usePolling(check, 30_000);

  const checkNow = async () => {
    setChecking(true);
    await check();
    setChecking(false);
  };

  return { state, checking, checkNow };
}
