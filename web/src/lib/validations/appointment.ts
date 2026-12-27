import { z } from "zod";

const slot = z.string().min(1, "Escolha a hora");
const reason = z.string().trim().min(1, "Diga o motivo: ele vai na mensagem").max(200, "Use até 200 caracteres");

export const rescheduleSchema = z.object({ starts_at: slot, reason });
export type RescheduleFields = z.infer<typeof rescheduleSchema>;

export const appointmentSchema = z.object({
  contact_id: z.string().min(1, "Escolha o cliente"),
  service_id: z.string().min(1, "Escolha o serviço"),
  starts_at: slot,
  attendee_name: z.string().trim().max(100, "Use até 100 caracteres").transform((text) => text || null),
});
export type AppointmentFields = z.input<typeof appointmentSchema>;
export type AppointmentValues = z.output<typeof appointmentSchema>;
