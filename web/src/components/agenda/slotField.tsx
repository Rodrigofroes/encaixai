"use client";

import { useId } from "react";
import { TextField } from "@/components/shared/fields";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSlots } from "@/hooks/useAppointment";
import type { SlotQuery } from "@/lib/api/appointment.service";
import { formatTime, toDay } from "@/lib/format";

interface SlotFieldProps {
  day: string;
  onDayChange: (day: string) => void;
  value: string;
  onValueChange: (startsAt: string) => void;
  /** `null`: falta escolher o serviço. */
  query: SlotQuery | null;
  error?: { message?: string };
  /** Horários escolhidos para outros clientes na mesma janela. */
  taken?: string[];
  /** Muda depois de cada envio, para buscar os horários de novo. */
  attempt?: number;
  /** Para o leitor de tela, quando há vários na mesma janela. */
  who?: string;
}

/** Dia e, dele, só os horários livres. */
export function SlotField({ day, onDayChange, value, onValueChange, query, error, taken, attempt = 0, who }: SlotFieldProps) {
  const ready = !!query && /^20\d{2}-\d{2}-\d{2}$/.test(day);
  return (
    <div className="grid grid-cols-2 items-start gap-4">
      <TextField
        label="Dia"
        type="date"
        aria-label={who && `Dia para ${who}`}
        min={toDay(new Date())}
        value={day}
        onChange={(event) => {
          onDayChange(event.target.value);
          onValueChange("");
        }}
      />
      {ready ? (
        <SlotSelect
          key={`${attempt} ${day} ${JSON.stringify(query)}`}
          {...{ day, query, value, onValueChange, error, taken, who }}
        />
      ) : (
        <Field data-invalid={!!error}>
          <FieldLabel>Hora</FieldLabel>
          <p className="flex min-h-14 items-center text-sm text-muted-foreground">
            {query ? "Escolha o dia." : "Escolha o serviço."}
          </p>
          {error && <FieldError>{error.message}</FieldError>}
        </Field>
      )}
    </div>
  );
}

type SlotSelectProps = Pick<SlotFieldProps, "day" | "value" | "onValueChange" | "error" | "taken" | "who"> & { query: SlotQuery };

function SlotSelect({ day, query, value, onValueChange, error, taken = [], who }: SlotSelectProps) {
  const id = useId();
  const { slots, error: failure, retry } = useSlots(day, query);
  const free = slots?.filter((slot) => slot === value || !taken.includes(slot));
  const placeholder = !slots ? "Buscando…" : free?.length ? "Escolha" : "Nenhum livre";
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>Hora</FieldLabel>
      {failure && !slots ? (
        <div role="alert" className="flex flex-col items-start gap-2 text-sm text-destructive">
          {failure}
          <Button variant="secondary" size="sm" onClick={retry}>
            Tentar de novo
          </Button>
        </div>
      ) : (
        <Select
          items={free?.map((slot) => ({ value: slot, label: formatTime(slot) }))}
          value={value || null}
          onValueChange={(next) => next && onValueChange(next)}
          disabled={!free?.length}
        >
          <SelectTrigger id={id} aria-label={who && `Hora para ${who}`} aria-invalid={!!error} aria-describedby={error && `${id}-erro`}>
            <SelectValue placeholder={placeholder} />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false} className="max-h-72">
            {free?.map((slot) => (
              <SelectItem key={slot} value={slot}>
                {formatTime(slot)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {error ? (
        <FieldError id={`${id}-erro`}>{error.message}</FieldError>
      ) : (
        slots && !free?.length && <FieldDescription>Fechado ou lotado. Tente outro dia.</FieldDescription>
      )}
    </Field>
  );
}
