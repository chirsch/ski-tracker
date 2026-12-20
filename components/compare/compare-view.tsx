import Link from "next/link";
import type { PlannerResult } from "@ski/core";
import { GoDayBadge, GoScoreLink } from "@/components/go-day";
import { WeatherIcon } from "@/components/dashboard/weather-icon";
import type { CompareDay, CompareMountain } from "@/lib/compare/assemble";
import {
  compareHref,
  HORIZON_DAYS,
  PRESET_LABELS,
  PRESETS,
  type PlannerRange,
} from "@/lib/compare/range";
import {
  addDays,
  dayLabel,
  formatInches,
  formatTemp,
  shortDate,
} from "@/lib/dashboard/format";
import { MountainFilterForm } from "@/components/mountain-filter";
import type { FilterSection } from "@/lib/dashboard/filter";
import type { View } from "@/lib/follows/view";

const muted = "text-black/60 dark:text-white/60";
const pill =
  "rounded-full border border-black/20 px-3 py-1 hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10";
const pillActive = "rounded-full bg-foreground px-3 py-1 text-background";
const bestCell =
  "bg-emerald-50 ring-2 ring-emerald-500 ring-inset dark:bg-emerald-950/40";

export interface CompareViewProps {
  /** Already filtered to the chosen view. */
  mountains: readonly CompareMountain[];
  planner: PlannerResult;
  range: PlannerRange;
  today: string;
  /** The mountain filter, as on the dashboard. */
  filter: { current: string; fallback: View; sections: FilterSection[] };
}

function dayOf(m: CompareMountain, date: string): CompareDay | undefined {
  return m.days.find((d) => d.date === date);
}

function dateHeading(date: string, today: string) {
  const rel = dayLabel(date, today);
  const short = shortDate(date);
  return rel === "Today" || rel === "Tomorrow"
    ? `${rel}, ${short.slice(5)}`
    : short;
}

/** "30 / 50 trails" from the latest report, or why there's nothing. */
function terrainText(m: CompareMountain): string {
  if (!m.hasReport) return "No report yet";
  if (m.trailsOpen != null && m.trailsTotal != null)
    return `${m.trailsOpen} / ${m.trailsTotal} trails`;
  if (m.liftsOpen != null && m.liftsTotal != null)
    return `${m.liftsOpen} / ${m.liftsTotal} lifts`;
  return "Terrain not reported";
}

function RangePicker({
  range,
  today,
  show,
}: {
  range: PlannerRange;
  today: string;
  show: string | null;
}) {
  const last = addDays(today, HORIZON_DAYS);
  return (
    <div className="space-y-2">
      <nav
        aria-label="Date range"
        className="flex flex-wrap items-center gap-2 text-sm"
      >
        {PRESETS.map((p) => (
          <Link
            key={p}
            href={compareHref({ kind: p }, show)}
            aria-current={range.kind === p ? "page" : undefined}
            scroll={false}
            className={range.kind === p ? pillActive : pill}
          >
            {PRESET_LABELS[p]}
          </Link>
        ))}
      </nav>
      <form
        action="/compare"
        className="flex flex-wrap items-end gap-2 text-sm"
        aria-label="Custom dates"
      >
        <input type="hidden" name="range" value="custom" />
        {show && <input type="hidden" name="show" value={show} />}
        <label className="flex flex-col gap-0.5">
          <span className={`text-xs ${muted}`}>From</span>
          <input
            type="date"
            name="from"
            min={today}
            max={last}
            defaultValue={range.from}
            className="rounded border border-black/20 bg-transparent px-2 py-1 dark:border-white/20"
          />
        </label>
        <label className="flex flex-col gap-0.5">
          <span className={`text-xs ${muted}`}>To</span>
          <input
            type="date"
            name="to"
            min={today}
            max={last}
            defaultValue={range.to}
            className="rounded border border-black/20 bg-transparent px-2 py-1 dark:border-white/20"
          />
        </label>
        <button
          type="submit"
          className={range.kind === "custom" ? pillActive : pill}
        >
          Custom dates
        </button>
      </form>
    </div>
  );
}

/** The dashboard's mountain filter, keeping the planner's date range. */
function PlannerFilter({
  filter,
  range,
}: {
  filter: CompareViewProps["filter"];
  range: PlannerRange;
}) {
  const hrefs = Object.fromEntries(
    filter.sections.flatMap((s) =>
      s.options.map((o) => [
        o.value,
        compareHref(range, o.value === filter.fallback ? null : o.value),
      ]),
    ),
  );
  const hidden: Record<string, string> = {};
  if (range.kind !== "weekend") hidden.range = range.kind;
  if (range.kind === "custom") {
    hidden.from = range.from;
    hidden.to = range.to;
  }
  return (
    <MountainFilterForm
      sections={filter.sections}
      current={filter.current}
      hrefs={hrefs}
      action="/compare"
      hidden={hidden}
    />
  );
}

function names(ids: readonly number[], byId: Map<number, CompareMountain>) {
  return ids.map((id) => byId.get(id)!.name).join(" or ");
}

/** One line per day: the best mountain to go to. */
function BestPicks({
  range,
  today,
  planner,
  byId,
}: {
  range: PlannerRange;
  today: string;
  planner: PlannerResult;
  byId: Map<number, CompareMountain>;
}) {
  return (
    <section aria-labelledby="best-picks" className="space-y-2">
      <h2 id="best-picks" className="text-lg font-semibold">
        Best pick
      </h2>
      <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {range.dates.map((date) => {
          const ids = planner.bestByDate.get(date) ?? [];
          const score = ids.length
            ? dayOf(byId.get(ids[0])!, date)?.score
            : null;
          return (
            <li
              key={date}
              className="flex items-center justify-between gap-2 rounded-lg border border-black/10 p-3 dark:border-white/10"
            >
              <div className="min-w-0">
                <div className={`text-xs ${muted}`}>
                  {dateHeading(date, today)}
                </div>
                <div className="truncate font-medium">
                  {ids.length
                    ? names(ids, byId)
                    : "No open mountain with a forecast"}
                </div>
              </div>
              {score && <GoDayBadge s={score} />}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function DayFacts({ d }: { d: CompareDay }) {
  return (
    <div className={`space-y-0.5 text-xs tabular-nums ${muted}`}>
      {(d.hiF != null || d.loF != null) && (
        <div>
          <WeatherIcon code={d.weatherCode} className="mr-1" />
          {formatTemp(d.hiF)} / {formatTemp(d.loF)}
        </div>
      )}
      {d.snowfallIn != null && d.snowfallIn > 0 && (
        <div className="text-sky-700 dark:text-sky-300">
          {formatInches(d.snowfallIn)} snow
        </div>
      )}
      {d.windMaxMph != null && <div>Wind {Math.round(d.windMaxMph)} mph</div>}
    </div>
  );
}

function NoForecast() {
  return <span className={`text-xs ${muted}`}>No forecast</span>;
}

/** Wide screens: mountains down, days across, best of each day outlined. */
function CompareTable({
  ordered,
  range,
  today,
  planner,
}: {
  ordered: readonly CompareMountain[];
  range: PlannerRange;
  today: string;
  planner: PlannerResult;
}) {
  const rank = new Map(planner.ranking.map((r) => [r.id, r]));
  return (
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <caption className="sr-only">
          Go-day score and forecast for each mountain, best first
        </caption>
        <thead>
          <tr className={`text-left text-xs ${muted}`}>
            <th
              scope="col"
              className="sticky left-0 bg-background py-2 pr-3 font-medium"
            >
              Mountain
            </th>
            <th scope="col" className="py-2 pr-3 font-medium">
              Open now
            </th>
            {range.dates.map((date) => (
              <th key={date} scope="col" className="px-2 py-2 font-medium">
                {dateHeading(date, today)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ordered.map((m) => {
            const r = rank.get(m.id);
            return (
              <tr key={m.id} className="align-top">
                <th
                  scope="row"
                  className="sticky left-0 border-t border-black/10 bg-background py-2 pr-3 text-left font-normal dark:border-white/10"
                >
                  <Link
                    href={`/m/${m.slug}`}
                    className="font-medium hover:underline"
                  >
                    {m.name}
                  </Link>
                  <div className={`text-xs ${muted}`}>
                    {m.state}
                    {r?.average != null && ` · avg ${Math.round(r.average)}`}
                  </div>
                </th>
                <td
                  className={`border-t border-black/10 py-2 pr-3 text-xs dark:border-white/10 ${muted}`}
                >
                  {terrainText(m)}
                </td>
                {range.dates.map((date) => {
                  const d = dayOf(m, date);
                  const best = planner.bestByDate.get(date)?.includes(m.id);
                  return (
                    <td
                      key={date}
                      className={`min-w-28 border-t border-black/10 px-2 py-2 dark:border-white/10 ${best ? bestCell : ""}`}
                    >
                      {d?.score ? (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1">
                            <GoDayBadge s={d.score} size="sm" />
                            {best && (
                              <span className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                                Best
                              </span>
                            )}
                          </div>
                          <DayFacts d={d} />
                        </div>
                      ) : (
                        <NoForecast />
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Phones: one section per day, mountains ranked by that day's score. */
function CompareDays({
  ordered,
  range,
  today,
  planner,
}: {
  ordered: readonly CompareMountain[];
  range: PlannerRange;
  today: string;
  planner: PlannerResult;
}) {
  return (
    <div className="space-y-6 md:hidden">
      {range.dates.map((date) => {
        const rows = ordered
          .map((m, i) => ({ m, d: dayOf(m, date), i }))
          .sort(
            (a, b) =>
              (b.d?.score?.score ?? -1) - (a.d?.score?.score ?? -1) ||
              a.i - b.i,
          );
        const best = planner.bestByDate.get(date) ?? [];
        return (
          <section
            key={date}
            aria-label={shortDate(date)}
            className="space-y-2"
          >
            <h3 className="font-semibold">{dateHeading(date, today)}</h3>
            <ol className="divide-y divide-black/10 rounded-lg border border-black/10 dark:divide-white/10 dark:border-white/10">
              {rows.map(({ m, d }) => (
                <li
                  key={m.id}
                  className={`flex items-start justify-between gap-3 p-3 ${best.includes(m.id) ? bestCell : ""}`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <Link
                      href={`/m/${m.slug}`}
                      className="font-medium hover:underline"
                    >
                      {m.name}
                    </Link>
                    {best.includes(m.id) && (
                      <span className="ml-2 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                        Best
                      </span>
                    )}
                    <div className={`text-xs ${muted}`}>{terrainText(m)}</div>
                    {d?.score && <DayFacts d={d} />}
                  </div>
                  <div className="shrink-0">
                    {d?.score ? (
                      <GoDayBadge s={d.score} size="sm" />
                    ) : (
                      <NoForecast />
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

export function CompareView({
  mountains,
  planner,
  range,
  today,
  filter,
}: CompareViewProps) {
  const show = filter.current !== filter.fallback ? filter.current : null;
  const byId = new Map(mountains.map((m) => [m.id, m]));
  const ordered = planner.ranking
    .map((r) => byId.get(r.id))
    .filter((m): m is CompareMountain => m != null);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <RangePicker range={range} today={today} show={show} />
        <PlannerFilter filter={filter} range={range} />
      </div>
      {mountains.length === 0 ? (
        <p className={muted}>
          {filter.current === "following" ? (
            <>
              You aren&apos;t following any mountains yet.{" "}
              <Link
                href={compareHref(
                  range,
                  filter.fallback === "all" ? null : "all",
                )}
                className="underline underline-offset-2"
              >
                Compare all mountains
              </Link>
              .
            </>
          ) : (
            "No mountains to compare."
          )}
        </p>
      ) : (
        <>
          <BestPicks
            range={range}
            today={today}
            planner={planner}
            byId={byId}
          />
          <section aria-labelledby="by-mountain" className="space-y-3">
            <h2 id="by-mountain" className="text-lg font-semibold">
              {range.dates.length === 1
                ? "Every mountain"
                : "Every mountain, best over these days first"}
            </h2>
            <CompareTable
              ordered={ordered}
              range={range}
              today={today}
              planner={planner}
            />
            <CompareDays
              ordered={ordered}
              range={range}
              today={today}
              planner={planner}
            />
          </section>
          <p className={`text-xs ${muted}`}>
            Go-day score 0–100. Days after today use the forecast and
            today&apos;s terrain, so they&apos;re less certain (dashed outline).
            A closed mountain is never the best pick. The forecast covers today
            and the next {HORIZON_DAYS} days. <GoScoreLink />
          </p>
        </>
      )}
    </div>
  );
}
