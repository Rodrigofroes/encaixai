import { request } from "@/lib/api/client";
import type { ApiResponse } from "@/types/api";
import { WEEKDAY_NAME, type BusinessDay, type Interval } from "@/types/entities/businessHoursEntity";

export const businessHoursService = {
  async list(): Promise<ApiResponse<BusinessDay[]>> {
    const result = await request<BusinessDay[]>({ url: "/business-hours" });
    if (!result.success) return result;
    return { ...result, data: result.data.map((day) => ({ ...day, name: WEEKDAY_NAME[day.weekday] })) };
  },
  /** Substitui o dia inteiro: enviar todas as faixas. */
  replace: (weekday: number, intervals: Interval[]) =>
    request<BusinessDay>({ method: "PUT", url: `/business-hours/${weekday}`, data: { intervals } }),
};
