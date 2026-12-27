import { z } from "zod";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Informe o horário");

export const MAX_INTERVALS = 10;

export const businessDaySchema = z
  .object({ intervals: z.array(z.object({ opens_at: time, closes_at: time })).max(MAX_INTERVALS) })
  .superRefine(({ intervals }, context) => {
    const fail = (index: number, field: "opens_at" | "closes_at", message: string) =>
      context.addIssue({ code: "custom", path: ["intervals", index, field], message });

    const valid = intervals.flatMap((interval, index) => {
      if (interval.closes_at > interval.opens_at) return [{ ...interval, index }];
      fail(index, "closes_at", "Deve ser depois da abertura");
      return [];
    });
    valid.sort((a, b) => a.opens_at.localeCompare(b.opens_at));
    // Encostar pode (12:00 e 12:00); sobrepor, não
    let previous = valid[0];
    for (const current of valid.slice(1)) {
      if (current.opens_at < previous.closes_at) {
        fail(current.index, "opens_at", `Sobrepõe a faixa das ${previous.opens_at}`);
      }
      if (current.closes_at > previous.closes_at) previous = current;
    }
  });

export type BusinessDayValues = z.infer<typeof businessDaySchema>;
