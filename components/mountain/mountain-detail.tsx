import Link from "next/link";
import type { ReactNode } from "react";
import { WeatherIcon } from "@/components/dashboard/weather-icon";
import {
  formatCount,
  formatDepthRange,
  formatInches,
  formatTemp,
  isStale,
  relativeTime,
} from "@/lib/dashboard/format";
import { trailBreakdown } from "@ski/core";
import { TrailBreakdownTable } from "@/components/difficulty";
import { FreshnessBadge } from "@/components/freshness-badge";
import { freshness } from "@/lib/dashboard/freshness";
import {
  currentWeather,
  forecastWeek,
  uniqueTrails,
  websiteUrl,
} from "@/lib/mountain/assemble";
import type { MountainDetailRows } from "@/lib/mountain/data";
import { buildChanges } from "@/lib/mountain/changes";
import {
  buildHistory,
  DEFAULT_RANGE,
  difficultyHistory,
  type RangeKey,
} from "@/lib/mountain/history";
import type { CurrentWeather } from "@/lib/mountain/types";
import { CrowdWeek } from "@/components/crowd";
import { GoDayWeek } from "@/components/go-day";
import { crowdDays, goDayCurrent, goDayDays } from "@/lib/go-day";
import { currentWaits } from "@/lib/lift-waits";
import { ForecastAccuracySection } from "./forecast-accuracy";
import { ChangesSection } from "./changes-section";
import { ForecastTable } from "./forecast-table";
import { HistorySection } from "./history-section";
import { followedTrails } from "@/lib/trail-follows/view";
import { LiftTable, TrailTable } from "./terrain-tables";
import { WebcamsSection } from "./webcams-section";

const muted = "text-black/60 dark:text-white/60";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className={`text-xs uppercase tracking-wide ${muted}`}>{label}</dt>
      <dd className="text-lg font-semibold">{value}</dd>
    </div>
  );
}

function WeatherNow({
  label,
  elevFt,
  w,
  resortTempF,
}: {
  label: string;
  elevFt: number;
  w: CurrentWeather | null;
  resortTempF: number | null;
}) {
  return (
    <div className="rounded-lg border border-black/10 p-3 dark:border-white/10">
      <div className={`text-sm ${muted}`}>
        {label} · {elevFt.toLocaleString("en-US")} ft
      </div>
      <div className="mt-1 flex items-center gap-2 text-2xl">
        {w && <WeatherIcon code={w.weatherCode} />}
        <span>{formatTemp(w?.tempF ?? resortTempF)}</span>
      </div>
      {w ? (
        <div className={`text-sm ${muted}`}>
          Feels like {formatTemp(w.feelsLikeF)}
          {w.windMph != null && (
            <>
              {" · "}Wind {Math.round(w.windMph)} mph
              {w.gustMph != null && `, gusts ${Math.round(w.gustMph)}`}
            </>
          )}
        </div>
      ) : (
        resortTempF != null && (
          <div className={`text-sm ${muted}`}>Resort-reported</div>
        )
      )}
    </div>
  );
}

function ReportTime({ rows, now }: { rows: MountainDetailRows; now: Date }) {
  const l = rows.latest;
  const at = l?.report_updated_at ?? l?.observed_at ?? null;
  if (!l?.snapshot_id || !at) {
    return <p className={`text-sm ${muted}`}>No report yet</p>;
  }
  const next = l.next_report_expected_at;
  return (
    <p className={`flex flex-wrap items-center gap-2 text-sm ${muted}`}>
      <span>
        {l.report_updated_at ? "Report updated" : "Report first seen"}{" "}
        <time dateTime={at}>{relativeTime(at, now)}</time>
      </span>
      {isStale(at, now) && (
        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
          Old report
        </span>
      )}
      {next && Date.parse(next) > now.getTime() && (
        <span>
          · Next report expected{" "}
          <time dateTime={next}>{relativeTime(next, now)}</time>
        </span>
      )}
    </p>
  );
}

export function MountainDetail({
  rows,
  now,
  today,
  range,
  compare,
  actions,
  notice,
  trailFollows,
  variant = "page",
  basePath = "/m",
}: {
  rows: MountainDetailRows;
  now: Date;
  today: string;
  range: RangeKey;
  compare: boolean;
  /** Controls shown beside the name, such as the follow button. */
  actions?: ReactNode;
  /** Shown under the header, such as NWS weather alerts. */
  notice?: ReactNode;
  /** The viewer's followed trails here; omit to hide trail follow controls. */
  trailFollows?: readonly { trail_key: string; trail_name: string }[] | null;
  /**
   * `panel` leaves out the header and headline numbers, for the split view,
   * which draws its own.
   */
  variant?: "page" | "panel";
  /** Where the mountain's page lives, for the range and changes links. */
  basePath?: string;
}) {
  const { mountain: m, latest: l } = rows;
  const history = buildHistory(rows.daily, range, today);
  const forecast = forecastWeek(rows.forecasts, today);
  const goDays = goDayDays(goDayCurrent(l), forecast, today);
  const waits = currentWaits(rows.liftWaits ?? [], now);
  const crowds = crowdDays(
    goDayCurrent(l),
    forecast,
    today,
    waits?.average ?? null,
  );
  const base = currentWeather(rows.weather, "base", now);
  const summit = currentWeather(rows.weather, "summit", now);
  const trails = uniqueTrails(rows.trails);
  const breakdown = trails.length ? trailBreakdown(trails) : null;
  const website = websiteUrl(m.conditions_url);
  const changes = rows.changes
    ? buildChanges(rows.changes, l, rows.lifts, rows.trails)
    : null;
  const keep = new URLSearchParams();
  if (range !== DEFAULT_RANGE) keep.set("range", range);
  if (compare) keep.set("compare", "1");

  return (
    <article className="space-y-10">
      {variant === "page" && (
        <header className="space-y-1">
          <Link href="/" className={`text-sm ${muted} hover:underline`}>
            ← All mountains
          </Link>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl font-semibold">{m.name}</h1>
            {actions}
          </div>
          <p className={muted}>
            {m.region}, {m.state} ·{" "}
            {website && (
              <>
                <a
                  href={website.href}
                  className="underline-offset-2 hover:underline"
                  rel="noreferrer"
                  target="_blank"
                >
                  {website.label}
                </a>
                {" · "}
              </>
            )}
            <a
              href={m.conditions_url}
              className="underline-offset-2 hover:underline"
              rel="noreferrer"
              target="_blank"
            >
              Resort report
            </a>
          </p>
          <ReportTime rows={rows} now={now} />
          <FreshnessBadge
            f={freshness(rows.health ?? undefined, m.timezone, now)}
            now={now}
          />
        </header>
      )}

      {notice}

      {variant === "page" && (
        <section aria-labelledby="now" className="space-y-4">
          <h2 id="now" className="sr-only">
            Current conditions
          </h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
            <Stat
              label="Lifts"
              value={formatCount(l?.lifts_open ?? null, l?.lifts_total ?? null)}
            />
            <Stat
              label="Trails"
              value={formatCount(
                l?.trails_open ?? null,
                l?.trails_total ?? null,
              )}
            />
            <Stat
              label="Base"
              value={formatDepthRange(
                l?.base_depth_min_in ?? null,
                l?.base_depth_max_in ?? null,
              )}
            />
            <Stat
              label="24h snow"
              value={formatInches(l?.new_snow_24h_in ?? null)}
            />
            <Stat
              label="7-day snow"
              value={formatInches(l?.new_snow_7d_in ?? null)}
            />
            <Stat
              label="Season total"
              value={formatInches(l?.season_total_in ?? null)}
            />
            <Stat label="Surface" value={l?.surface_primary ?? "–"} />
            <Stat label="Wind" value={l?.wind ?? "–"} />
          </dl>
          {l?.surface_secondary && (
            <p className="text-sm">
              <span className={muted}>Also: </span>
              {l.surface_secondary}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <WeatherNow
              label="Base"
              elevFt={m.base_elev_ft}
              w={base}
              resortTempF={l?.base_temp_f ?? null}
            />
            <WeatherNow
              label="Summit"
              elevFt={m.summit_elev_ft}
              w={summit}
              resortTempF={l?.summit_temp_f ?? null}
            />
          </div>
        </section>
      )}

      {changes && l?.snapshot_id != null && (
        <ChangesSection
          slug={m.slug}
          basePath={basePath}
          view={changes}
          now={now}
          timeZone={m.timezone}
          keep={keep}
        />
      )}

      <WebcamsSection webcams={rows.webcams} name={m.name} />

      {breakdown && <TrailBreakdownTable b={breakdown} />}

      <GoDayWeek days={goDays} today={today} />

      <CrowdWeek days={crowds} today={today} />

      <ForecastTable
        days={forecast}
        today={today}
        baseElevFt={m.base_elev_ft}
        summitElevFt={m.summit_elev_ft}
      />

      <ForecastAccuracySection
        rows={rows.accuracy ?? []}
        today={today}
        summitElevFt={m.summit_elev_ft}
      />

      <HistorySection
        slug={m.slug}
        basePath={basePath}
        history={history}
        compare={compare}
        byDifficulty={difficultyHistory(rows.difficultyDaily, history.days)}
      />

      <LiftTable lifts={rows.lifts} waits={waits} timeZone={m.timezone} />
      <TrailTable
        trails={trails}
        follow={
          trailFollows
            ? {
                mountainId: m.id,
                followed: followedTrails(trailFollows, trails),
              }
            : undefined
        }
      />
    </article>
  );
}
