/** Horários no formato "09:00". */
export interface Interval {
  opens_at: string;
  closes_at: string;
}

/** A API devolve "segunda", em minúsculas: a tela usa o nome completo. */
export const WEEKDAY_NAME = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];

export interface BusinessDay {
  /** 0 = domingo. */
  weekday: number;
  name: string;
  /** Vazio = fechado. */
  intervals: Interval[];
}
