import { z } from "zod";
import { toDay } from "@/lib/format";

const time = z.string().transform((text) => text || null);

export const holidaySchema = z
  .object({
    name: z.string().trim().min(1, "Informe o nome").max(100, "Use até 100 caracteres"),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data")
      .refine((date) => date >= "2000-01-01" && date <= "2100-12-31", "Use uma data entre 2000 e 2100"),
    repeats_yearly: z.boolean(),
    /** Só do formulário: dia inteiro ignora os horários. */
    whole_day: z.boolean(),
    closed_from: time,
    closed_until: time,
  })
  .superRefine((values, context) => {
    const fail = (field: "date" | "closed_from" | "closed_until", message: string) =>
      context.addIssue({ code: "custom", path: [field], message });
    if (values.date < toDay(new Date()) && !values.repeats_yearly) {
      fail("date", "Essa data já passou. Para valer nos próximos anos, ligue Repetir todo ano");
    }
    if (values.whole_day) return;
    if (!values.closed_from && !values.closed_until) fail("closed_from", "Informe ao menos um horário");
    if (values.closed_until && values.closed_until <= (values.closed_from ?? "00:00")) {
      fail("closed_until", "Deve ser depois do início");
    }
  })
  .transform(({ whole_day, ...values }) => (whole_day ? { ...values, closed_from: null, closed_until: null } : values));

export type HolidayFields = z.input<typeof holidaySchema>;
export type HolidayValues = z.output<typeof holidaySchema>;
