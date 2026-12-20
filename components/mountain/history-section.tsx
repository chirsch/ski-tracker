import Link from "next/link";
import {
  DEFAULT_RANGE,
  RANGE_KEYS,
  RANGE_LABELS,
  type DifficultySeries,
  type History,
  type HistoryPoint,
  type RangeKey,
} from "@/lib/mountain/history";
import type { DifficultyKey } from "@ski/core";
import {
  HistoryChart,
  type ChartSeries,
  type SeriesTone,
} from "./history-chart";

/** Green and blue as on trail maps; the two black ratings get dark gray and orange. */
const DIFFICULTY_TONE: Record<DifficultyKey, SeriesTone> = {
  easier: "3",
  more_difficult: "1",
  most_difficult: "4",
  expert: "2",
};

const muted = "text-black/60 dark:text-white/60";
const pill =
  "rounded-full border border-black/20 px-3 py-1 hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10";
const pillActive = "rounded-full bg-foreground px-3 py-1 text-background";

function href(path: string, range: RangeKey, compare: boolean) {
  const q = new URLSearchParams();
  if (range !== DEFAULT_RANGE) q.set("range", range);
  if (compare) q.set("compare", "1");
  const s = q.toString();
  return `${path}${s ? `?${s}` : ""}`;
}

function pick(points: HistoryPoint[], key: keyof HistoryPoint) {
  return points.map((p) => p[key]);
}

const longDate = (d: string) =>
  new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${d}T00:00:00Z`));

/** Range and comparison choices as plain links, so they work without client JavaScript. */
function Controls({
  path,
  range,
  compare,
  canCompare,
}: {
  /** The mountain page's path, such as `/m/gore`. */
  path: string;
  range: RangeKey;
  compare: boolean;
  canCompare: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <nav aria-label="History range" className="flex flex-wrap gap-2">
        {RANGE_KEYS.map((key) => (
          <Link
            key={key}
            href={href(path, key, compare)}
            aria-current={key === range ? "page" : undefined}
            scroll={false}
            className={key === range ? pillActive : pill}
          >
            {RANGE_LABELS[key]}
          </Link>
        ))}
      </nav>
      {canCompare && (
        <Link
          href={href(path, range, !compare)}
          aria-pressed={compare}
          scroll={false}
          className={compare ? pillActive : pill}
        >
          Compare last season
        </Link>
      )}
    </div>
  );
}

export function HistorySection({
  slug,
  history,
  compare,
  byDifficulty = null,
  basePath = "/m",
}: {
  slug: string;
  /** Where the mountain's page lives; the split view uses its own. */
  basePath?: string;
  history: History;
  compare: boolean;
  /** Trails open per difficulty on `history.days`; the chart is left out when null. */
  byDifficulty?: DifficultySeries[] | null;
}) {
  const { days, current, lastSeason, range } = history;
  const showPast = compare && lastSeason != null;

  const withPast = (
    key: keyof HistoryPoint,
    first: Omit<ChartSeries, "values">,
  ): ChartSeries[] => {
    const out: ChartSeries[] = [{ ...first, values: pick(current, key) }];
    const past = showPast ? pick(lastSeason, key) : [];
    // Leave last season out of a chart it has nothing to add to.
    if (past.some((v) => v != null)) {
      out.push({
        id: "last",
        label: "Last season",
        tone: "past",
        values: past,
      });
    }
    return out;
  };

  const thisSeason = { id: "this", label: "This season", tone: "1" } as const;

  return (
    <section aria-labelledby="history" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="history" className="text-xl font-semibold">
            History
          </h2>
          <p className={`text-sm ${muted}`}>
            {longDate(history.from)} to {longDate(history.to)}
            {" · "}
            {history.daysWithData === 0
              ? "no reports yet"
              : `${history.daysWithData} of ${days.length} days reported`}
            . Days without a report are left as gaps.
          </p>
        </div>
        <Controls
          path={`${basePath}/${slug}`}
          range={range}
          compare={showPast}
          canCompare={lastSeason != null}
        />
      </div>

      <div className="grid gap-8 md:grid-cols-2">
        <HistoryChart
          title="Base depth"
          caption="Shaded from the shallowest to the deepest reported figure; the line is the deepest"
          unit="in"
          kind="line"
          days={days}
          zeroBased
          series={[
            {
              ...thisSeason,
              values: pick(current, "baseMaxIn"),
              low: pick(current, "baseMinIn"),
            },
            ...(showPast
              ? [
                  {
                    id: "last",
                    label: "Last season",
                    tone: "past" as const,
                    values: pick(lastSeason, "baseMaxIn"),
                    low: pick(lastSeason, "baseMinIn"),
                  },
                ]
              : []),
          ]}
        />
        <HistoryChart
          title="New snow"
          caption="Largest 24-hour snowfall reported each day"
          unit="in"
          kind="bar"
          days={days}
          zeroBased
          series={withPast("snowIn", thisSeason)}
        />
        <HistoryChart
          title="Trails open"
          integer
          caption="Most trails open at any report that day"
          unit=""
          kind="line"
          days={days}
          zeroBased
          series={withPast("trailsOpen", thisSeason)}
        />
        {byDifficulty && (
          <HistoryChart
            title="Trails open by difficulty"
            integer
            caption="Most trails of each rating open at any report that day"
            unit=""
            kind="line"
            days={days}
            zeroBased
            series={byDifficulty.map((d) => ({
              id: d.key,
              label: d.label,
              tone: DIFFICULTY_TONE[d.key],
              values: d.values,
            }))}
          />
        )}
        <HistoryChart
          title="Lifts open"
          integer
          caption="Most lifts open at any report that day"
          unit=""
          kind="line"
          days={days}
          zeroBased
          series={withPast("liftsOpen", thisSeason)}
        />
        <HistoryChart
          title="Temperature"
          caption="Resort-reported, at the day's last report"
          unit="°F"
          kind="line"
          days={days}
          reference={{ value: 32, label: "32°F" }}
          series={[
            {
              id: "base",
              label: "Base",
              tone: "1",
              values: pick(current, "baseTempF"),
            },
            {
              id: "summit",
              label: "Summit",
              tone: "2",
              values: pick(current, "summitTempF"),
            },
          ]}
        />
      </div>
    </section>
  );
}
