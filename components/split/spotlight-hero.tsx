"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { GoDayDay, GoDayScore } from "@ski/core";
import { WeatherIcon } from "@/components/dashboard/weather-icon";
import { dayLabel, formatTemp } from "@/lib/dashboard/format";
import { BAND_GLOW, BAND_TEXT, share } from "@/lib/split/rail";
import type { CurrentWeather } from "@/lib/mountain/types";
import { CountUp, ScoreRing } from "./motion";

const muted = "text-black/55 dark:text-white/55";

/** Everything the panel's header shows, already worked out on the server. */
export interface SpotlightData {
  name: string;
  region: string;
  state: string;
  resortUrl: string;
  website: { href: string; label: string } | null;
  /** "Report updated 2 hours ago" and the like. */
  reportLine: string;
  stale: boolean;
  liftsOpen: number | null;
  liftsTotal: number | null;
  trailsOpen: number | null;
  trailsTotal: number | null;
  baseMinIn: number | null;
  baseMaxIn: number | null;
  snow24hIn: number | null;
  snow7dIn: number | null;
  seasonIn: number | null;
  surface: string | null;
  base: {
    elevFt: number;
    w: CurrentWeather | null;
    resortTempF: number | null;
  };
  summit: {
    elevFt: number;
    w: CurrentWeather | null;
    resortTempF: number | null;
  };
  today: string;
  goToday: GoDayScore | null;
  goWeek: GoDayDay[];
  /** Inches of snow to draw falling: today's new or forecast snow. */
  snowfallIn: number;
}

const inch = (n: number) =>
  `${n < 10 ? n.toFixed(1).replace(/\.0$/, "") : Math.round(n)}″`;

/** A big number with a label, and an optional bar for open-of-total. */
function Tile({
  label,
  children,
  fill,
  tone,
  delay,
}: {
  label: string;
  children: ReactNode;
  fill?: number | null;
  tone: string;
  delay: number;
}) {
  return (
    <div className="beta-tile rounded-2xl border border-black/[0.07] bg-white/60 p-4 backdrop-blur-sm dark:border-white/[0.08] dark:bg-white/[0.03]">
      <dt
        className={`text-[11px] font-medium tracking-[0.14em] uppercase ${muted}`}
      >
        {label}
      </dt>
      <dd className="mt-1.5 text-3xl font-semibold tracking-tight">
        {children}
      </dd>
      {fill !== undefined && (
        <div
          aria-hidden
          className="mt-3 h-1.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]"
        >
          <div
            className={`beta-meter h-full rounded-full bg-current ${tone}`}
            style={{
              width: `${(fill ?? 0) * 100}%`,
              animationDelay: `${delay}ms`,
            }}
          />
        </div>
      )}
    </div>
  );
}

function OpenOf({
  open,
  total,
  delay,
}: {
  open: number | null;
  total: number | null;
  delay: number;
}) {
  if (open == null && total == null) return <>–</>;
  return (
    <>
      <CountUp value={open} delay={delay} fallback="?" />
      <span className={`text-lg font-medium ${muted}`}> / {total ?? "?"}</span>
    </>
  );
}

function WeatherChip({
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
  const temp = w?.tempF ?? resortTempF;
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-black/[0.07] px-4 py-3 dark:border-white/[0.08]">
      <WeatherIcon code={w?.weatherCode ?? null} className="text-2xl" />
      <div className="min-w-0">
        <div className={`text-xs ${muted}`}>
          {label} · {elevFt.toLocaleString("en-US")} ft
        </div>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-xl font-semibold tabular-nums">
            {formatTemp(temp)}
          </span>
          {w && (
            <span className={`text-xs ${muted}`}>
              feels {formatTemp(w.feelsLikeF)}
              {w.windMph != null && ` · wind ${Math.round(w.windMph)}`}
              {w.gustMph != null && `, gusts ${Math.round(w.gustMph)}`}
              {w.windMph != null && " mph"}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/** Seven bars, one per day's go-day score, that grow in one after another. */
function WeekBars({ days, today }: { days: GoDayDay[]; today: string }) {
  if (days.every((d) => !d.score)) return null;
  return (
    <section aria-label="Go-day score, next 7 days">
      <h2
        className={`mb-2 text-[11px] font-medium tracking-[0.14em] uppercase ${muted}`}
      >
        Next 7 days
      </h2>
      <ol className="grid h-36 grid-cols-7 items-end gap-2">
        {days.map((d, i) => {
          const s = d.score;
          const pct = s && s.label !== "Closed" ? Math.max(6, s.score) : 4;
          return (
            <li
              key={d.date}
              className="flex h-full flex-col items-center justify-end gap-1.5"
              title={
                s
                  ? `${dayLabel(d.date, today)}: ${s.score} ${s.label}`
                  : undefined
              }
            >
              <span className="text-xs font-semibold tabular-nums">
                {s && s.label !== "Closed" ? s.score : "–"}
              </span>
              <div className="relative mx-auto w-full max-w-14 flex-1">
                <div
                  className={`beta-bar absolute inset-x-0 bottom-0 rounded-t-xl rounded-b-md bg-current ${
                    s ? BAND_TEXT[s.label] : BAND_TEXT.Closed
                  } ${d.date === today ? "" : "opacity-60"}`}
                  style={{
                    height: `${pct}%`,
                    animationDelay: `${450 + i * 70}ms`,
                  }}
                />
              </div>
              <span
                className={`text-xs ${d.date === today ? "font-semibold" : muted}`}
              >
                {dayLabel(d.date, today) === "Tomorrow"
                  ? "Tmrw"
                  : dayLabel(d.date, today)}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Flakes drawn from a fixed seed, so server and browser agree. */
function Snowfall({ inches }: { inches: number }) {
  if (inches <= 0) return null;
  const n = Math.min(46, Math.round(10 + inches * 5));
  // Rounded so the server's and the browser's style strings match.
  const rand = (i: number, k: number) => {
    const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
    return Math.round((x - Math.floor(x)) * 1000) / 1000;
  };
  return (
    <div aria-hidden className="beta-snow pointer-events-none absolute inset-0">
      {Array.from({ length: n }, (_, i) => (
        <span
          key={i}
          style={{
            left: `${(rand(i, 1) * 100).toFixed(1)}%`,
            width: `${(2 + rand(i, 2) * 4).toFixed(1)}px`,
            height: `${(2 + rand(i, 2) * 4).toFixed(1)}px`,
            animationDuration: `${(7 + rand(i, 3) * 9).toFixed(1)}s, ${(3 + rand(i, 4) * 3).toFixed(1)}s`,
            animationDelay: `${(-rand(i, 5) * 14).toFixed(1)}s, ${(-rand(i, 6) * 4).toFixed(1)}s`,
            opacity: (0.35 + rand(i, 7) * 0.5).toFixed(2),
          }}
        />
      ))}
    </div>
  );
}

/**
 * The top of the split view's right panel: name, today's go-day score ring,
 * headline numbers that count up, current weather and the week's scores.
 * Falling snow when there is new or forecast snow today.
 */
export function SpotlightHero({
  d,
  actions,
}: {
  d: SpotlightData;
  actions?: ReactNode;
}) {
  const glow = BAND_GLOW[d.goToday?.label ?? "Closed"];
  const tone = d.goToday ? BAND_TEXT[d.goToday.label] : BAND_TEXT.Closed;
  const hasBase = d.baseMinIn != null || d.baseMaxIn != null;
  return (
    <div className="space-y-6">
      <header
        className="beta-hero relative isolate overflow-hidden rounded-[28px] border border-black/[0.07] p-6 sm:p-8 dark:border-white/[0.08]"
        style={{ ["--glow" as string]: glow }}
      >
        <div aria-hidden className="beta-aurora absolute inset-0 -z-10" />
        <Snowfall inches={d.snowfallIn} />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <p className={`text-sm ${muted}`}>
              {d.region}, {d.state}
              {d.website && (
                <>
                  {" · "}
                  <a
                    href={d.website.href}
                    target="_blank"
                    rel="noreferrer"
                    className="underline-offset-2 hover:underline"
                  >
                    {d.website.label}
                  </a>
                </>
              )}
              {" · "}
              <a
                href={d.resortUrl}
                target="_blank"
                rel="noreferrer"
                className="underline-offset-2 hover:underline"
              >
                Resort report
              </a>
            </p>
            <h1 className="beta-title text-4xl font-semibold tracking-tight sm:text-5xl">
              {d.name}
            </h1>
            <p className={`flex flex-wrap items-center gap-2 text-sm ${muted}`}>
              <span>{d.reportLine}</span>
              {d.stale && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                  Old report
                </span>
              )}
            </p>
          </div>
          {actions}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-6">
          <ScoreRing s={d.goToday} size={128} stroke={10} />
          <div className="min-w-0 flex-1 space-y-2">
            <p
              className={`text-[11px] font-medium tracking-[0.14em] uppercase ${muted}`}
            >
              Today&apos;s go-day score
            </p>
            {d.goToday && d.goToday.reasons.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {d.goToday.reasons.map((r, i) => (
                  <li
                    key={r.text}
                    className="beta-chip rounded-full border border-black/[0.08] bg-white/70 px-3 py-1 text-sm dark:border-white/10 dark:bg-white/[0.06]"
                    style={{ animationDelay: `${600 + i * 90}ms` }}
                  >
                    <span
                      aria-hidden
                      className={
                        r.tone === "good"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-amber-600 dark:text-amber-400"
                      }
                    >
                      {r.tone === "good" ? "▲ " : "▼ "}
                    </span>
                    {r.text}
                  </li>
                ))}
              </ul>
            ) : (
              <p className={`text-sm ${muted}`}>Not enough data to score.</p>
            )}
            <Link
              href="/go-score"
              className={`inline-block text-xs ${muted} underline underline-offset-2`}
            >
              How the score works
            </Link>
          </div>
        </div>

        <dl className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile
            label="Lifts open"
            fill={share(d.liftsOpen, d.liftsTotal)}
            tone={tone}
            delay={300}
          >
            <OpenOf open={d.liftsOpen} total={d.liftsTotal} delay={200} />
          </Tile>
          <Tile
            label="Trails open"
            fill={share(d.trailsOpen, d.trailsTotal)}
            tone={tone}
            delay={380}
          >
            <OpenOf open={d.trailsOpen} total={d.trailsTotal} delay={260} />
          </Tile>
          <Tile label="Base depth" tone={tone} delay={0}>
            {hasBase ? (
              <>
                {d.baseMinIn != null &&
                d.baseMaxIn != null &&
                d.baseMinIn !== d.baseMaxIn ? (
                  <>
                    <CountUp value={d.baseMinIn} delay={320} />
                    <span className={`px-1 text-2xl font-normal ${muted}`}>
                      –
                    </span>
                    <CountUp value={d.baseMaxIn} delay={320} />
                  </>
                ) : (
                  <CountUp value={d.baseMaxIn ?? d.baseMinIn} delay={320} />
                )}
                <span className={`text-lg font-medium ${muted}`}> in</span>
              </>
            ) : (
              "–"
            )}
          </Tile>
          <Tile label="New snow 24h" tone={tone} delay={0}>
            {d.snow24hIn == null ? (
              "–"
            ) : (
              <>
                <CountUp value={d.snow24hIn} delay={380} format={inch} />
                {d.snow7dIn != null && (
                  <span className={`block text-xs font-normal ${muted}`}>
                    {inch(d.snow7dIn)} this week
                    {d.seasonIn != null && ` · ${inch(d.seasonIn)} season`}
                  </span>
                )}
              </>
            )}
          </Tile>
        </dl>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <WeatherChip label="Base" {...d.base} />
          <WeatherChip label="Summit" {...d.summit} />
        </div>
        {d.surface && (
          <p className={`mt-3 text-sm ${muted}`}>
            Surface: <span className="text-foreground">{d.surface}</span>
          </p>
        )}
      </header>

      <WeekBars days={d.goWeek} today={d.today} />
    </div>
  );
}
