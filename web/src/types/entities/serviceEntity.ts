export interface Service {
  id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  /** Em centavos. `null`: o agente não informa preço. */
  price_cents: number | null;
  active: boolean;
}
