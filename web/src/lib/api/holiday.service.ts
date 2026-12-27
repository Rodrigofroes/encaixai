import { request } from "@/lib/api/client";
import type { HolidayValues } from "@/lib/validations/holiday";
import type { Holiday } from "@/types/entities/holidayEntity";

export const holidayService = {
  list: () => request<Holiday[]>({ url: "/holidays" }),
  create: (values: HolidayValues) =>
    request<Holiday>({ method: "POST", url: "/holidays", data: values }),
  remove: (id: string) => request<void>({ method: "DELETE", url: `/holidays/${id}` }),
};
