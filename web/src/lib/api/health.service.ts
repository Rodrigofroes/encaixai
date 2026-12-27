import { http, toFailure } from "@/lib/api/client";
import type { ApiResponse } from "@/types/api";
import type { HealthReport } from "@/types/entities/healthEntity";

export const healthService = {
  /** Fora de `/api/v1` e sem `data`. Com algo fora do ar, o `503` traz o relatório: é resposta, não erro. */
  async ready(): Promise<ApiResponse<HealthReport>> {
    try {
      const { data } = await http.get<{ dependencies: HealthReport }>("/api/health", {
        baseURL: "",
        validateStatus: () => true,
      });
      if (data?.dependencies) return { success: true, data: data.dependencies, meta: undefined };
      return toFailure(null);
    } catch (reason) {
      return toFailure(reason);
    }
  },
};
