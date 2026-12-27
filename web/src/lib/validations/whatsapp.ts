import { z } from "zod";

export const connectionSchema = z.object({
  phone: z.string().transform((text, context) => {
    const digits = text.replace(/[\s+().-]/g, "");
    // Só DDD e número: é do Brasil
    const phone = !text.trim().startsWith("+") && /^\d{10,11}$/.test(digits) ? `55${digits}` : digits;
    if (/^\d{10,15}$/.test(phone)) return phone;
    context.addIssue({ code: "custom", message: "Informe o número com DDD, como (11) 90000-0001" });
    return z.NEVER;
  }),
});

export type ConnectionFields = z.input<typeof connectionSchema>;
export type ConnectionValues = z.output<typeof connectionSchema>;
