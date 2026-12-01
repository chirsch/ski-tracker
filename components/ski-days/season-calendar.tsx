import { mutedClass } from "@/components/admin/ui";
import { shortDate } from "@/lib/dashboard/format";
import type { SeasonCalendar as Calendar } from "@/lib/ski-days/calendar";
import type { MountainRef } from "@/lib/ski-days/season";

const WEEKDAYS = ["", "Mon", "", "Wed", "", "Fri", ""];

function Swatch({ className, style }: { className?: string; style: object }) {
  return (
    <span
      aria-hidden
      className={`inline-block size-3 rounded-[2px] ${className ?? ""}`}
      style={style}
    />
  );
}

/**
 * GitHub-style season calendar: one column per week, one square per day,
 * filled on days skied. A filled square links to that day in the list below.
 */
export function SeasonCalendar({
  calendar,
  mountains,
  today,
}: {
  calendar: Calendar;
  mountains: MountainRef[];
  today: string;
}) {
  const names = new Map(mountains.map((m) => [m.id, m.name]));
  const n = calendar.weeks.length;
  return (
    <figure className="space-y-2" aria-labelledby="season-calendar-title">
      <figcaption id="season-calendar-title" className="text-lg font-semibold">
        Season calendar
      </figcaption>
      <div
        className="grid max-w-lg gap-[2px] text-[10px] leading-none"
        style={{
          gridTemplateColumns: `auto repeat(${n}, minmax(0, 1fr))`,
        }}
      >
        <span />
        {calendar.weeks.map((_, w) => {
          const m = calendar.months.find((x) => x.week === w);
          return (
            <span
              key={w}
              aria-hidden
              className={`overflow-visible whitespace-nowrap pb-1 ${mutedClass}`}
            >
              {m?.label ?? ""}
            </span>
          );
        })}
        {WEEKDAYS.map((label, row) => (
          <Row
            key={row}
            row={row}
            label={label}
            calendar={calendar}
            names={names}
            today={today}
          />
        ))}
      </div>
      <p className={`flex items-center gap-3 text-xs ${mutedClass}`}>
        <span className="flex items-center gap-1">
          <Swatch style={{ background: "var(--chart-1)" }} /> Skied
        </span>
        <span className="flex items-center gap-1">
          <Swatch style={{ background: "var(--chart-grid)" }} /> No day logged
        </span>
      </p>
    </figure>
  );
}

function Row({
  row,
  label,
  calendar,
  names,
  today,
}: {
  row: number;
  label: string;
  calendar: Calendar;
  names: Map<number, string>;
  today: string;
}) {
  return (
    <>
      <span aria-hidden className={`pr-1 ${mutedClass} self-center`}>
        {label}
      </span>
      {calendar.weeks.map((week) => {
        const c = week[row];
        if (c.outside) return <span key={c.day} />;
        const ring =
          c.day === today ? "outline outline-1 outline-foreground" : "";
        if (!c.mountainIds.length)
          return (
            <span
              key={c.day}
              title={shortDate(c.day)}
              className={`aspect-square rounded-[2px] ${ring}`}
              style={{
                background: c.future ? "transparent" : "var(--chart-grid)",
                boxShadow: c.future
                  ? "inset 0 0 0 1px var(--chart-grid)"
                  : undefined,
              }}
            />
          );
        const where = c.mountainIds
          .map((id) => names.get(id))
          .filter(Boolean)
          .join(" and ");
        const label = `${shortDate(c.day)}: ${where}${c.rating ? `, ${c.rating} of 5 stars` : ""}`;
        return (
          <a
            key={c.day}
            href={`#day-${c.day}`}
            title={label}
            aria-label={label}
            className={`aspect-square rounded-[2px] hover:opacity-80 ${ring}`}
            style={{ background: "var(--chart-1)" }}
          />
        );
      })}
    </>
  );
}
