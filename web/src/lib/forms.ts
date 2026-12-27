import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import type { ApiFailure } from "@/types/api";

/**
 * Mostra a falha da API no formulário: `422` no campo certo, `409` no campo repetido e o resto no topo.
 * Os campos do formulário têm o mesmo nome dos da API.
 */
export function showFailure<T extends FieldValues, O>(
  form: UseFormReturn<T, unknown, O>,
  failure: ApiFailure,
  conflictField?: Path<T>,
) {
  if (failure.code === "conflict" && conflictField) {
    form.setError(conflictField, { message: failure.details }, { shouldFocus: true });
    return;
  }
  const known = form.getValues();
  const others: string[] = [];
  for (const [field, message] of Object.entries(failure.fields)) {
    // "intervals[0].closes_at" → "intervals.0.closes_at"
    const path = field.replace(/\[(\d+)\]/g, ".$1") as Path<T>;
    if (path.split(".")[0] in known) form.setError(path, { message });
    else others.push(message);
  }
  if (others.length || !Object.keys(failure.fields).length) {
    form.setError("root", { message: others.join(". ") || failure.details });
  }
}

/** Só o que mudou, para o `PATCH`. */
export function changes<T extends object>(before: Partial<T>, after: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(after).filter(([key, value]) => before[key as keyof T] !== value),
  ) as Partial<T>;
}
