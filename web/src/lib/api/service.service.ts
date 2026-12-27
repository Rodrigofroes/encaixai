import { request } from "@/lib/api/client";
import type { ServiceValues } from "@/lib/validations/service";
import type { Service } from "@/types/entities/serviceEntity";

export const serviceService = {
  list: () => request<Service[]>({ url: "/services" }),
  create: (values: ServiceValues) => request<Service>({ method: "POST", url: "/services", data: values }),
  update: (id: string, values: Partial<ServiceValues>) =>
    request<Service>({ method: "PATCH", url: `/services/${id}`, data: values }),
  /** A API não apaga: o serviço fica inativo. */
  remove: (id: string) => request<void>({ method: "DELETE", url: `/services/${id}` }),
};
