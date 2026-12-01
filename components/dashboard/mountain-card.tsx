import Link from "next/link";
import { formatNetOpenChange } from "@ski/core";
import { TrailBreakdownStrip } from "@/components/difficulty";
import {
  dayLabel,
  formatCount,
  formatDepthRange,
  formatInches,
  formatPrice,
  formatTemp,
  isStale,
  localDate,
  relativeTime,
  shortDate,
} from "@/lib/dashboard/format";
import type { DashboardMountain } from "@/lib/dashboard/types";
import { FollowButton } from "@/components/follow-button";
import { WeatherAlertBadge } from "@/components/weather-alerts";
import type { WeatherAlert } from "@/lib/alerts/types";
import { FreshnessBadge } from "@/components/freshness-badge";
import { GoDayBadge, GoDayReasons } from "@/components/go-day";
import { WeatherIcon } from "./weather-icon";

const muted = "text-black/60 dark:text-white/60";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className={`text-xs uppercase tracking-wide ${muted}`}>{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/** The season passes a mountain is on; each links to the dashboard filtered to it. */
function PassBadges({ passes }: { passes: readonly CardPass[] }) {
  if (passes.length === 0) return null;
  return (
    <ul aria-label="Passes" className="mt-1.5 flex flex-wrap gap-1.5">
      {passes.map((p) => (
        <li key={p.slug}>
          <Link
            href={p.href}
            title={`Show ${p.name} mountains`}
            className="inline-block rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-900 hover:underline dark:border-indigo-400/30 dark:bg-indigo-900/30 dark:text-indigo-200"
          >
            {p.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** A pass badge on a card: the group's name and the filtered dashboard link. */
export interface CardPass {
  slug: string;
  name: string;
  href: string;
}

function NextReport({ m, now }: { m: DashboardMountain; now: Date }) {
  const at = m.nextReportExpectedAt;
  if (!at || Date.parse(at) <= now.getTime()) return null;
  return (
    <p className={`text-sm ${muted}`}>
      Next report expected <time dateTime={at}>{relativeTime(at, now)}</time>
    </p>
  );
}

function ReportTime({ m, now }: { m: DashboardMountain; now: Date }) {
  // Without a resort time (common pre-season), fall back to when the report was seen.
  const at = m.reportUpdatedAt ?? m.checkedAt;
  if (!m.hasReport || !at) {
    return <p className={`text-sm ${muted}`}>No report yet</p>;
  }
  return (
    <p className={`flex flex-wrap items-center gap-2 text-sm ${muted}`}>
      <span>
        {m.reportUpdatedAt ? "Report updated" : "Report first seen"}{" "}
        <time dateTime={at}>{relativeTime(at, now)}</time>
      </span>
      {isStale(at, now) && (
        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
          Old report
        </span>
      )}
    </p>
  );
}

function Forecast({ m, now }: { m: DashboardMountain; now: Date }) {
  if (m.forecast.length === 0) return null;
  const today = localDate(now, m.timezone);
  return (
    <ol
      aria-label="3-day forecast"
      className="grid grid-cols-3 gap-2 border-t border-black/10 pt-3 text-center text-sm dark:border-white/10"
    >
      {m.forecast.map((d) => (
        <li key={d.date} className="space-y-0.5">
          <div className={`text-xs ${muted}`}>{dayLabel(d.date, today)}</div>
          <div className="h-6 text-lg leading-6">
            <WeatherIcon code={d.weatherCode} />
          </div>
          <div className="tabular-nums">
            {formatTemp(d.hiF)}
            <span className={muted}> / {formatTemp(d.loF)}</span>
          </div>
          {d.snowfallIn != null && d.snowfallIn > 0 && (
            <div className="text-xs text-sky-700 tabular-nums dark:text-sky-300">
              {formatInches(d.snowfallIn)} snow
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

/** "+2 lifts, +6 trails since yesterday"; hidden without an earlier report. */
function SinceYesterday({ m }: { m: DashboardMountain }) {
  if (!m.sinceYesterday) return null;
  const summary = formatNetOpenChange(m.sinceYesterday);
  return (
    <p className={`text-sm ${summary ? "font-medium tabular-nums" : muted}`}>
      <Link href={`/m/${m.slug}#changes`} className="hover:underline">
        {summary
          ? `${summary} since yesterday`
          : "No change in open lifts or trails since yesterday"}
      </Link>
    </p>
  );
}

/**
 * One mountain on the dashboard. Every field may be missing, for example
 * before the season starts. `following` is null when follows are unavailable,
 * which hides the follow button.
 */
export function MountainCard({
  m,
  now,
  following = null,
  alerts = [],
  passes = [],
}: {
  m: DashboardMountain;
  now: Date;
  following?: boolean | null;
  /** Active NWS winter alerts, worst first. */
  alerts?: readonly WeatherAlert[];
  /** Season passes the mountain is on, in display order. */
  passes?: readonly CardPass[];
}) {
  return (
    <article className="flex w-full flex-col gap-4 rounded-xl border border-black/10 p-4 dark:border-white/15">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">
            <Link href={`/m/${m.slug}`} className="hover:underline">
              {m.name}
            </Link>
          </h2>
          <p className={`text-sm ${muted}`}>
            {m.region}, {m.state}
          </p>
          <PassBadges passes={passes} />
          {alerts.length > 0 && (
            <p className="mt-1">
              <WeatherAlertBadge alerts={alerts} />
            </p>
          )}
          {m.goDay && (
            <div className="mt-1.5">
              <GoDayBadge s={m.goDay} />
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-start gap-3">
          {(m.currentTempF != null || m.weatherCode != null) && (
            <div className="flex items-center gap-1.5 text-xl tabular-nums">
              <WeatherIcon code={m.weatherCode} />
              <span>{formatTemp(m.currentTempF)}</span>
            </div>
          )}
          {following !== null && (
            <FollowButton
              mountainId={m.id}
              name={m.name}
              following={following}
            />
          )}
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        <Stat label="Lifts" value={formatCount(m.liftsOpen, m.liftsTotal)} />
        <Stat label="Trails" value={formatCount(m.trailsOpen, m.trailsTotal)} />
        <Stat
          label="Base"
          value={formatDepthRange(m.baseDepthMinIn, m.baseDepthMaxIn)}
        />
        <Stat label="24h snow" value={formatInches(m.newSnow24hIn)} />
      </dl>

      <SinceYesterday m={m} />

      {m.goDay && m.goDay.label !== "Closed" && <GoDayReasons s={m.goDay} />}

      {m.trailBreakdown && <TrailBreakdownStrip b={m.trailBreakdown} />}

      {m.surfacePrimary && (
        <p className="text-sm">
          <span className={muted}>Surface: </span>
          {m.surfacePrimary}
        </p>
      )}

      <Forecast m={m} now={now} />

      <footer className="mt-auto flex flex-col gap-1 border-t border-black/10 pt-3 dark:border-white/10">
        <ReportTime m={m} now={now} />
        <FreshnessBadge f={m.freshness} now={now} />
        <NextReport m={m} now={now} />
        {m.cheapestTicket && (
          <p className="text-sm">
            Adult day ticket from{" "}
            <span className="font-semibold">
              {formatPrice(m.cheapestTicket.priceUsd)}
            </span>{" "}
            <span className={muted}>
              ({shortDate(m.cheapestTicket.skiDate)})
            </span>
          </p>
        )}
      </footer>
    </article>
  );
}
