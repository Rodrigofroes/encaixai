export interface Contact {
  id: string;
  name: string | null;
  phone: string;
  last_contact_at: string | null;
  next_appointment_at: string | null;
  created_at: string;
}

export interface ContactAppointment {
  id: string;
  service: string;
  status: "scheduled" | "cancelled" | "completed";
  starts_at: string;
  ends_at: string;
  attendee_name: string | null;
}

export interface ContactDetail extends Contact {
  /** Interno: nem o agente nem o cliente veem. */
  notes: string | null;
  appointments: ContactAppointment[];
}
