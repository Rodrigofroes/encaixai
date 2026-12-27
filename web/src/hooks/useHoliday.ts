"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useResource } from "@/hooks/useResource";
import { holidayService } from "@/lib/api/holiday.service";
import { showFailure } from "@/lib/forms";
import { holidaySchema, type HolidayFields, type HolidayValues } from "@/lib/validations/holiday";
import type { Holiday } from "@/types/entities/holidayEntity";

const EMPTY_VALUES: HolidayFields = {
  name: "",
  date: "",
  repeats_yearly: false,
  whole_day: true,
  closed_from: "",
  closed_until: "",
};

export function useHolidays() {
  const { data: holidays, error, reload, retry } = useResource(holidayService.list);

  const remove = async (holiday: Holiday): Promise<boolean> => {
    const result = await holidayService.remove(holiday.id);
    // 404: alguém já removeu, e o resultado é o mesmo
    const gone = result.success || result.code === "not_found";
    if (gone) {
      toast.success(`${holiday.name} foi removido`);
      await reload();
    } else toast.error("Não foi possível remover", { description: result.details });
    return gone;
  };

  return { holidays, error, retry, reload, remove };
}

export function useHolidayForm() {
  const form = useForm<HolidayFields, unknown, HolidayValues>({
    resolver: zodResolver(holidaySchema),
    defaultValues: EMPTY_VALUES,
  });

  const create = async (values: HolidayValues): Promise<Holiday | null> => {
    const result = await holidayService.create(values);
    if (!result.success) {
      showFailure(form, result, "date");
      return null;
    }
    toast.success("Feriado salvo");
    return result.data;
  };

  return { form, create };
}
