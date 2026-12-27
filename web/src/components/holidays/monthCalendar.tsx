import { cva } from "class-variance-authority";
import { fallsOn, monthWeeks } from "@/lib/holidays";
import type { Holiday } from "@/types/entities/holidayEntity";

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long" });

const dayVariants = cva("mx-auto flex size-10 items-center justify-center rounded-md", {
  variants: {
    holiday: { true: "bg-info-soft font-semibold text-info", false: "" },
    today: { true: "ring-2 ring-highlight-text", false: "" },
  },
});

interface MonthCalendarProps {
  year: number;
  /** 0 = janeiro; 12 vira janeiro do ano seguinte. */
  month: number;
  today: string;
  holidays: Holiday[];
}

export function MonthCalendar({ year, month, today, holidays }: MonthCalendarProps) {
  const first = new Date(year, month, 1);
  const name = monthName.format(first);
  return (
    <table className="w-full table-fixed text-center text-sm">
      <caption className="pb-3 text-left text-lg font-semibold">
        {name.charAt(0).toUpperCase() + name.slice(1)} {first.getFullYear()}
      </caption>
      <thead>
        <tr>
          {WEEKDAYS.map((day) => (
            <th key={day} scope="col" className="pb-2 text-xs font-medium text-muted-foreground">
              <span aria-hidden>{day[0]}</span>
              <span className="sr-only">{day}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {monthWeeks(year, month).map((week, index) => (
          <tr key={index}>
            {week.map((day, weekday) => {
              const names = day ? holidays.filter((holiday) => fallsOn(holiday, day)).map(({ name }) => name) : [];
              return (
                <td key={weekday} className="p-0.5">
                  {day && (
                    <span
                      title={names.join(", ") || undefined}
                      aria-current={day === today ? "date" : undefined}
                      className={dayVariants({ holiday: names.length > 0, today: day === today })}
                    >
                      {Number(day.slice(8))}
                      {names.length > 0 && <span className="sr-only">, {names.join(", ")}</span>}
                    </span>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
