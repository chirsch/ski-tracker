import Link from "next/link";
import { notFound } from "next/navigation";
import { FollowButton } from "@/components/follow-button";
import { MountainDetail } from "@/components/mountain/mountain-detail";
import { LogDayButton } from "@/components/ski-days/log-day-button";
import { WeatherAlertBanner } from "@/components/weather-alerts";
import { loadActiveAlerts } from "@/lib/alerts/data";
import { isStale, relativeTime } from "@/lib/dashboard/format";
import { loadFollowedIds } from "@/lib/follows/data";
import { goDayCurrent, goDayDays } from "@/lib/go-day";
import {
  currentWeather,
  forecastWeek,
  websiteUrl,
} from "@/lib/mountain/assemble";
import type { ChangesMode } from "@/lib/mountain/changes";
import {
  loadMountainDetail,
  type MountainDetailRows,
} from "@/lib/mountain/data";
import type { RangeKey } from "@/lib/mountain/history";
import { loadMyDaysAt } from "@/lib/ski-days/data";
import { seasonRange, seasonYear } from "@/lib/ski-days/season";
import { loadTrailFollows } from "@/lib/trail-follows/data";
import { SpotlightHero, type SpotlightData } from "./spotlight-hero";

function reportLine(rows: MountainDetailRows, now: Date) {
  const l = rows.latest;
  const at = l?.report_updated_at ?? l?.observed_at ?? null;
  if (!l?.snapshot_id || !at) return { text: "No report yet", stale: false };
  const verb = l.report_updated_at ? "Report updated" : "Report first seen";
  return { text: `${verb} ${relativeTime(at, now)}`, stale: isStale(at, now) };
}

/** Works out the header's numbers from the detail rows. */
export function spotlightData(
  rows: MountainDetailRows,
  now: Date,
  today: string,
): SpotlightData {
  const { mountain: m, latest: l } = rows;
  const forecast = forecastWeek(rows.forecasts, today);
  const goWeek = goDayDays(goDayCurrent(l), forecast, today);
  const goToday = goWeek.find((d) => d.date === today)?.score ?? null;
  const todayForecastSnow =
    forecast.find((d) => d.date === today)?.base?.snowfallIn ?? 0;
  const report = reportLine(rows, now);
  return {
    name: m.name,
    region: m.region,
    state: m.state,
    resortUrl: m.conditions_url,
    website: websiteUrl(m.conditions_url),
    reportLine: report.text,
    stale: report.stale,
    liftsOpen: l?.lifts_open ?? null,
    liftsTotal: l?.lifts_total ?? null,
    trailsOpen: l?.trails_open ?? null,
    trailsTotal: l?.trails_total ?? null,
    baseMinIn: l?.base_depth_min_in ?? null,
    baseMaxIn: l?.base_depth_max_in ?? null,
    snow24hIn: l?.new_snow_24h_in ?? null,
    snow7dIn: l?.new_snow_7d_in ?? null,
    seasonIn: l?.season_total_in ?? null,
    surface: l?.surface_primary ?? null,
    base: {
      elevFt: m.base_elev_ft,
      w: currentWeather(rows.weather, "base", now),
      resortTempF: l?.base_temp_f ?? null,
    },
    summit: {
      elevFt: m.summit_elev_ft,
      w: currentWeather(rows.weather, "summit", now),
      resortTempF: l?.summit_temp_f ?? null,
    },
    today,
    goToday,
    goWeek,
    snowfallIn: Math.max(l?.new_snow_24h_in ?? 0, todayForecastSnow ?? 0),
  };
}

/**
 * The split view's right panel for one mountain: the animated header, then
 * the same sections as the mountain page. Loads its own data.
 */
export async function MountainPanel({
  slug,
  range,
  compare,
  changes,
  picked = true,
}: {
  slug: string;
  /** False on the home page, where phones show the list instead of this panel. */
  picked?: boolean;
  range: RangeKey;
  compare: boolean;
  changes: ChangesMode;
}) {
  const [result, followedIds, alerts] = await Promise.all([
    loadMountainDetail(slug, changes),
    loadFollowedIds(),
    loadActiveAlerts(),
  ]);
  if (!result.ok) {
    if (result.notFound) notFound();
    return (
      <p role="alert" className="text-red-700 dark:text-red-300">
        {result.message} Try reloading the page.
      </p>
    );
  }
  const { mountain } = result.rows;
  const [myDays, trailFollows] = await Promise.all([
    loadMyDaysAt(mountain.id, seasonRange(seasonYear(result.today)).from),
    loadTrailFollows(mountain.id),
  ]);

  return (
    <div
      data-beta-picked={picked || undefined}
      className="beta-enter space-y-10"
    >
      <Link
        href="/"
        className="-mt-1 mb-2 inline-flex items-center gap-1.5 rounded-full border border-black/10 px-3.5 py-2 text-sm font-medium text-black/70 hover:bg-black/5 lg:hidden dark:border-white/15 dark:text-white/75 dark:hover:bg-white/10"
      >
        <span aria-hidden>←</span> All mountains
      </Link>
      <SpotlightHero
        d={spotlightData(result.rows, result.now, result.today)}
        actions={
          (myDays || followedIds) && (
            <div className="flex flex-wrap items-start gap-2">
              {myDays && (
                <LogDayButton
                  mountainId={mountain.id}
                  today={result.today}
                  seasonDays={myDays}
                />
              )}
              {followedIds && (
                <FollowButton
                  mountainId={mountain.id}
                  name={mountain.name}
                  following={followedIds.has(mountain.id)}
                />
              )}
            </div>
          )
        }
      />
      <div className="beta-stagger">
        <MountainDetail
          variant="panel"
          rows={result.rows}
          trailFollows={trailFollows}
          now={result.now}
          today={result.today}
          range={range}
          compare={compare}
          notice={
            <WeatherAlertBanner
              alerts={alerts.get(mountain.id) ?? []}
              now={result.now}
              timezone={mountain.timezone}
            />
          }
        />
      </div>
    </div>
  );
}
