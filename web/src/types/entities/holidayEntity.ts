export interface Holiday {
  id: string;
  /** "2026-12-24", sem fuso. */
  date: string;
  name: string;
  repeats_yearly: boolean;
  /** Sem os dois: dia inteiro. Só um deles: de tal hora em diante, ou até tal hora. */
  closed_from: string | null;
  closed_until: string | null;
  /** Agendamentos futuros que caem no feriado. */
  affected_appointments: number;
}
