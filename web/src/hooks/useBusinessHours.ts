"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useResource } from "@/hooks/useResource";
import { businessHoursService } from "@/lib/api/businessHours.service";
import { showFailure } from "@/lib/forms";
import { businessDaySchema, type BusinessDayValues } from "@/lib/validations/businessHours";
import type { BusinessDay } from "@/types/entities/businessHoursEntity";

const FIRST_INTERVAL = { opens_at: "09:00", closes_at: "18:00" };

/** Os sete dias, com fechar e copiar. */
export function useBusinessHours() {
  const { data: days, error, reload, retry } = useResource(businessHoursService.list);

  const close = async (day: BusinessDay): Promise<boolean> => {
    const result = await businessHoursService.replace(day.weekday, []);
    if (result.success) {
      toast.success(`${day.name}: fechado`);
      await reload();
    } else toast.error("Não foi possível fechar o dia", { description: result.details });
    return result.success;
  };

  /** Um pedido por dia: se um falhar, os anteriores já valem e os que faltam são ditos. */
  const copy = async (source: BusinessDay, targets: BusinessDay[]): Promise<BusinessDay[]> => {
    const failed: BusinessDay[] = [];
    let reason = "";
    for (const day of targets) {
      const result = await businessHoursService.replace(day.weekday, source.intervals);
      if (!result.success) {
        failed.push(day);
        reason = result.details;
      }
    }
    await reload();
    if (failed.length) {
      toast.error(`Não foi possível copiar para ${failed.map((day) => day.name).join(", ")}`, { description: reason });
    } else toast.success("Horário copiado");
    return failed;
  };

  return { days, error, retry, reload, close, copy };
}

/** Formulário das faixas de um dia. */
export function useBusinessDayForm(day: BusinessDay) {
  const form = useForm<BusinessDayValues>({
    resolver: zodResolver(businessDaySchema),
    // Abrir um dia fechado começa com uma faixa pronta para ajustar
    defaultValues: { intervals: day.intervals.length ? day.intervals : [FIRST_INTERVAL] },
  });

  const save = async (values: BusinessDayValues): Promise<boolean> => {
    const result = await businessHoursService.replace(day.weekday, values.intervals);
    if (result.success) toast.success(values.intervals.length ? "Horário salvo" : `${day.name}: fechado`);
    else showFailure(form, result);
    return result.success;
  };

  return { form, save };
}
