import { request } from "@/lib/api/client";
import type { Appointment, AppointmentDetail } from "@/types/entities/appointmentEntity";

/** Horário novo de um serviço, ou de um agendamento que vai mudar. */
export type SlotQuery = { service_id: string } | { appointment_id: string };

export interface NewAppointment {
  contact_id: string;
  service_id: string;
  starts_at: string;
  attendee_name: string | null;
}

export interface Reschedule {
  starts_at: string;
  reason: string;
}

export const appointmentService = {
  /** Os dois dias entram no período. */
  list: (from: string, to: string) => request<Appointment[]>({ url: "/appointments", params: { from, to } }),
  onHoliday: (holidayId: string) => request<Appointment[]>({ url: `/holidays/${holidayId}/appointments` }),
  get: (id: string) => request<AppointmentDetail>({ url: `/appointments/${id}` }),
  create: (data: NewAppointment) => request<AppointmentDetail>({ method: "POST", url: "/appointments", data }),
  reschedule: (id: string, data: Reschedule) =>
    request<AppointmentDetail>({ method: "PATCH", url: `/appointments/${id}`, data }),
  slots: (date: string, query: SlotQuery) => request<string[]>({ url: "/availability", params: { date, ...query } }),
};
