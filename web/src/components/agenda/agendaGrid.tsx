import { cva } from "class-variance-authority";
import { cn } from "cn";
import { closedSpans, minutesOf, onDay, openSpans, visibleRange, weekdayOf, type Span } from "@/lib/agenda";
import { contactName, formatTime } from "@/lib/format";
import { fallsOn } from "@/lib/holidays";
import type { Appointment } from "@/types/entities/appointmentEntity";
import { WEEKDAY_NAME, type BusinessDay } from "@/types/entities/businessHoursEntity";
import type { Holiday } from "@/types/entities/holidayEntity";

/** Pixels por minuto: meia hora tem 48 px e cabe em duas linhas. */
const SCALE = 1.6;

const eventVariants = cva("absolute inset-0", {
  variants: { sync: { synced: "bg-highlight-soft", pending: "bg-warning-soft", failed: "bg-destructive-soft" } },
});

interface AgendaGridProps {
  days: string[];
  today: string;
  appointments: Appointment[];
  hours: BusinessDay[];
  holidays: Holiday[];
  onOpen: (appointment: Appointment) => void;
  className?: string;
}

export function AgendaGrid({ days, today, appointments, hours, holidays, onOpen, className }: AgendaGridProps) {
  const range = visibleRange(hours, appointments);
  const height = (range.end - range.start) * SCALE;
  const marks = Array.from({ length: (range.end - range.start) / 60 }, (_, index) => range.start + index * 60);
  const columns = { gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` };
  const place = ({ start, end }: Span) => ({ top: (start - range.start) * SCALE, height: (end - start) * SCALE });

  return (
    <div className={cn("overflow-hidden rounded-2xl border bg-card p-3 sm:p-4", className)}>
      {days.length > 1 && (
        <div className="grid pb-3" style={columns}>
          <span />
          {days.map((day) => (
            <div
              key={day}
              aria-current={day === today ? "date" : undefined}
              className={cn(
                "mx-1 flex flex-col items-center rounded-2xl py-2",
                day === today && "bg-highlight-soft text-highlight-text",
              )}
            >
              <span className="text-sm text-muted-foreground">{WEEKDAY_NAME[weekdayOf(day)].slice(0, 3)}</span>
              <span className="text-2xl font-semibold">{Number(day.slice(8))}</span>
            </div>
          ))}
        </div>
      )}
      <div className="relative grid" style={columns}>
        <div className="relative" style={{ height }}>
          {marks.map((minute) => (
            <span key={minute} className="absolute text-xs text-muted-foreground" style={{ top: (minute - range.start) * SCALE + 4 }}>
              {String(minute / 60).padStart(2, "0")}:00
            </span>
          ))}
        </div>
        {days.map((day) => {
          const closed = closedSpans(openSpans(day, hours, holidays), range);
          const names = holidays.filter((holiday) => fallsOn(holiday, day)).map(({ name }) => name);
          return (
            <ul key={day} aria-label={`${WEEKDAY_NAME[weekdayOf(day)]}, dia ${Number(day.slice(8))}`} className="relative border-l" style={{ height }}>
              {marks.map((minute) => (
                <li key={minute} aria-hidden className="absolute inset-x-0 border-t" style={{ top: (minute - range.start) * SCALE }} />
              ))}
              {closed.map((span) => (
                <li
                  key={span.start}
                  className="absolute inset-x-1 my-1 flex items-center justify-center rounded-[0.875rem] bg-secondary text-center text-sm text-muted-foreground"
                  style={{ ...place(span), height: (span.end - span.start) * SCALE - 8 }}
                >
                  {names.length ? names.join(", ") : "Fechado"}
                </li>
              ))}
              {onDay(appointments, day).map((item) => {
                const start = minutesOf(item.starts_at);
                const end = minutesOf(item.ends_at) > start ? minutesOf(item.ends_at) : range.end;
                const box = place({ start, end });
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onOpen(item)}
                      aria-label={`${formatTime(item.starts_at)}, ${contactName(item.contact)}, ${item.service.name}`}
                      className="absolute inset-x-1 flex min-h-7 flex-col overflow-hidden rounded-[0.875rem] bg-card px-2.5 py-1 text-left text-sm leading-tight outline-none hover:ring-2 hover:ring-ring/50 focus-visible:ring-3 focus-visible:ring-ring"
                      style={{ top: box.top + 2, height: box.height - 4 }}
                    >
                      {/* A cor é translúcida: o fundo do botão esconde o "Fechado" que estiver atrás */}
                      <span aria-hidden className={eventVariants({ sync: item.sync_status })} />
                      <span className="relative truncate font-semibold">
                        {contactName(item.contact)}
                      </span>
                      <span className="relative truncate text-muted-foreground">
                        {formatTime(item.starts_at)} {item.service.name}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          );
        })}
      </div>
    </div>
  );
}
