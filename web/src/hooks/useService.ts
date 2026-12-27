"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useResource } from "@/hooks/useResource";
import { serviceService } from "@/lib/api/service.service";
import { changes, showFailure } from "@/lib/forms";
import { priceInput } from "@/lib/format";
import { serviceSchema, type ServiceFields, type ServiceValues } from "@/lib/validations/service";
import type { Service } from "@/types/entities/serviceEntity";

const EMPTY_VALUES: ServiceFields = {
  name: "",
  description: "",
  duration_minutes: "",
  price_cents: "",
  active: true,
};

/** Lista de serviços, com desativar e reativar. */
export function useServices() {
  const { data: services, error, reload, retry } = useResource(serviceService.list);
  const [busyId, setBusyId] = useState<string | null>(null);

  const setActive = async (service: Service, active: boolean): Promise<boolean> => {
    setBusyId(service.id);
    const result = active
      ? await serviceService.update(service.id, { active })
      : await serviceService.remove(service.id);
    if (result.success) {
      toast.success(active ? `${service.name} voltou a ser oferecido` : `${service.name} não será mais oferecido`);
      await reload();
    } else {
      toast.error(active ? "Não foi possível reativar" : "Não foi possível desativar", { description: result.details });
    }
    setBusyId(null);
    return result.success;
  };

  return { services, error, retry, reload, busyId, setActive };
}

/** Formulário de cadastro e edição. Os dois devolvem `true` quando salvou. */
export function useServiceForm(service?: Service) {
  const form = useForm<ServiceFields, unknown, ServiceValues>({
    resolver: zodResolver(serviceSchema),
    defaultValues: service
      ? {
          name: service.name,
          description: service.description ?? "",
          duration_minutes: String(service.duration_minutes),
          price_cents: priceInput(service.price_cents),
          active: service.active,
        }
      : EMPTY_VALUES,
  });

  const create = async (values: ServiceValues): Promise<boolean> => {
    const result = await serviceService.create(values);
    if (result.success) toast.success("Serviço criado");
    else showFailure(form, result, "name");
    return result.success;
  };

  const update = async (current: Service, values: ServiceValues): Promise<boolean> => {
    const changed = changes<ServiceValues>(current, values);
    // A API recusa alteração vazia
    if (!Object.keys(changed).length) return true;
    const result = await serviceService.update(current.id, changed);
    if (result.success) toast.success("Serviço atualizado");
    else showFailure(form, result, "name");
    return result.success;
  };

  return { form, create, update };
}
