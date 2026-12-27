import { z } from "zod";

const optional = (limit: number) =>
  z.string().trim().max(limit, `Use até ${limit} caracteres`).transform((text) => text || null);

export const contactSchema = z.object({ name: optional(100), notes: optional(1000) });

export type ContactFields = z.input<typeof contactSchema>;
export type ContactValues = z.output<typeof contactSchema>;
