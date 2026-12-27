import { z } from "zod";
import { parsePrice } from "@/lib/format";

export const serviceSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome").max(100, "Use até 100 caracteres"),
  description: z
    .string()
    .trim()
    .max(500, "Use até 500 caracteres")
    .transform((text) => text || null),
  duration_minutes: z
    .string()
    .trim()
    .regex(/^\d{1,4}$/, "De 1 a 1440 minutos")
    .transform(Number)
    .pipe(z.number().min(1, "De 1 a 1440 minutos").max(1440, "De 1 a 1440 minutos")),
  price_cents: z.string().transform((text, context) => {
    const cents = parsePrice(text);
    if (cents !== undefined && (cents ?? 0) <= 100_000_000) return cents;
    context.addIssue({ code: "custom", message: cents ? "Até R$ 1.000.000,00" : "Use um valor como 35,90" });
    return z.NEVER;
  }),
  active: z.boolean(),
});

/** O que a pessoa digita. */
export type ServiceFields = z.input<typeof serviceSchema>;
/** O que vai para a API. */
export type ServiceValues = z.output<typeof serviceSchema>;
