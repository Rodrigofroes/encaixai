"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { usePolling } from "@/hooks/usePolling";
import { useResource } from "@/hooks/useResource";
import { addDays, nextOpenDay, weekOf } from "@/lib/agenda";
import { appointmentService, type SlotQuery } from "@/lib/api/appointment.service";
import { businessHoursService } from "@/lib/api/businessHours.service";
import { holidayService } from "@/lib/api/holiday.service";
import { formatAppointment, toDay } from "@/lib/format";
import { showFailure } from "@/lib/forms";
import {
  appointmentSchema,
  rescheduleSchema,
  type AppointmentFields,
  type AppointmentValues,
  type RescheduleFields,
} from "@/lib/validations/appointment";
import { isSettling, type Appointment } from "@/types/entities/appointmentEntity";
import type { Holiday } from "@/types/entities/holidayEntity";

const IDLE_INTERVAL = 60_000;
const SETTLING_INTERVAL = 4_000;

/** A semana do dia escolhido, com expediente e feriados. */
export function useAgenda() {
  const [day, setDay] = useState(() => toDay(new Date()));
  const week = weekOf(day);
  const [from, to] = [week[0], week[6]];
  // Com o período junto: ao trocar de semana, a anterior não aparece nos dias da nova
  const load = useCallback(async () => {
    const result = await appointmentService.list(from, to);
    return result.success ? { ...result, data: { from, items: result.data } } : result;
  }, [from, to]);
  const appointments = useResource(load);
  const hours = useResource(businessHoursService.list);
  const holidays = useResource(holidayService.list);
  const items = appointments.data?.from === from ? appointments.data.items : null;

  usePolling(appointments.reload, items?.some(isSettling) ? SETTLING_INTERVAL : IDLE_INTERVAL, { immediate: false });

  return {
    day,
    setDay,
    week,
    move: (days: number) => setDay((current) => addDays(current, days)),
    appointments: items,
    hours: hours.data,
    holidays: holidays.data,
    error: appointments.error ?? hours.error ?? holidays.error,
    reload: appointments.reload,
    retry: () => [appointments, hours, holidays].forEach((resource) => resource.retry()),
  };
}

export function useAppointment(id: string) {
  const load = useCallback(() => appointmentService.get(id), [id]);
  const { data: appointment, error, reload, retry } = useResource(load);
  usePolling(reload, SETTLING_INTERVAL, { immediate: false, enabled: !!appointment && isSettling(appointment) });
  return { appointment, error, retry };
}

/** Horários livres de um dia. Usar com `key`: muda o dia, começa de novo. */
export function useSlots(day: string, query: SlotQuery) {
  const target = JSON.stringify(query);
  const load = useCallback(() => appointmentService.slots(day, JSON.parse(target) as SlotQuery), [day, target]);
  const { data: slots, error, retry } = useResource(load);
  return { slots, error, retry };
}

export function useRescheduleForm(appointment: Appointment) {
  const form = useForm<RescheduleFields>({
    resolver: zodResolver(rescheduleSchema),
    defaultValues: { starts_at: "", reason: "" },
  });

  const save = async (values: RescheduleFields): Promise<boolean> => {
    const result = await appointmentService.reschedule(appointment.id, values);
    if (result.success) {
      toast.success(`Remarcado para ${formatAppointment(values.starts_at)}`, {
        description: "O cliente é avisado assim que o Google confirmar.",
      });
    } else {
      if (result.code === "conflict") form.setValue("starts_at", "");
      showFailure(form, result, "starts_at");
    }
    return result.success;
  };

  return { form, save };
}

export function useAppointmentForm() {
  const form = useForm<AppointmentFields, unknown, AppointmentValues>({
    resolver: zodResolver(appointmentSchema),
    defaultValues: { contact_id: "", service_id: "", starts_at: "", attendee_name: "" },
  });

  const create = async (values: AppointmentValues): Promise<boolean> => {
    const result = await appointmentService.create(values);
    if (result.success) {
      toast.success(`Marcado para ${formatAppointment(values.starts_at)}`, {
        description: "O cliente é avisado assim que o Google confirmar.",
      });
    } else {
      if (result.code === "conflict") form.setValue("starts_at", "");
      showFailure(form, result, "starts_at");
    }
    return result.success;
  };

  return { form, create };
}

export interface Move {
  day: string;
  starts_at: string;
  error?: string;
}

/** Clientes marcados em um feriado e o novo horário de cada um. */
export function useHolidayAppointments(holiday: Holiday) {
  const load = useCallback(async () => {
    const [items, hours, holidays] = await Promise.all([
      appointmentService.onHoliday(holiday.id),
      businessHoursService.list(),
      holidayService.list(),
    ]);
    if (!items.success) return items;
    // Sem expediente ou feriados, só a sugestão de dia fica menos certeira
    const open = hours.success ? hours.data : [];
    const closed = holidays.success ? holidays.data : [holiday];
    return {
      ...items,
      data: items.data.map((item) => ({ item, suggestion: nextOpenDay(toDay(new Date(item.starts_at)), open, closed) })),
    };
  }, [holiday]);
  const { data: rows, error, reload, retry } = useResource(load);
  const [moves, setMoves] = useState<Record<string, Move>>({});
  const [saving, setSaving] = useState<string[]>([]);
  const [moved, setMoved] = useState(0);
  const [attempt, setAttempt] = useState(0);

  const moveOf = (id: string): Move =>
    moves[id] ?? { day: rows?.find(({ item }) => item.id === id)?.suggestion ?? "", starts_at: "" };
  const setMove = (id: string, move: Move) => setMoves((current) => ({ ...current, [id]: move }));

  /** Um por vez: se um falhar, os outros já valem, e ele continua na lista com o motivo. */
  const reschedule = async (ids: string[], reason: string): Promise<void> => {
    setSaving(ids);
    let done = 0;
    for (const id of ids) {
      const move = moveOf(id);
      const result = await appointmentService.reschedule(id, { starts_at: move.starts_at, reason });
      if (result.success) done++;
      else setMove(id, { ...move, starts_at: "", error: Object.values(result.fields)[0] ?? result.details });
    }
    await reload();
    setMoved((count) => count + done);
    setAttempt((count) => count + 1);
    setSaving([]);
    if (done) {
      toast.success(done === 1 ? "1 cliente remarcado" : `${done} clientes remarcados`, {
        description: "Cada um é avisado assim que o Google confirmar.",
      });
    }
    if (done < ids.length) toast.error("Alguns não foram remarcados", { description: "Veja o motivo em cada cliente." });
  };

  return { rows, error, retry, moveOf, setMove, reschedule, saving, moved, attempt };
}
