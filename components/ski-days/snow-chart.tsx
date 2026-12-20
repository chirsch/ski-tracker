"use client";

import { useEffect, useRef, useState } from "react";
import { mutedClass } from "@/components/admin/ui";
import { shortDate } from "@/lib/dashboard/format";
import type { MountainTotal } from "@/lib/ski-days/season";
import type { SnowChart as Chart } from "@/lib/ski-days/snow";

/** Matches the plot's h-40. */
const PLOT_HEIGHT = 160;
const top = (y: number) => `${(1 - y) * 100}%`;

/**
 * A mountain's base depth through the season with the user's days there
 * marked on the line. One mountain at a time; buttons switch between them.
 */
export function SnowChart({
  charts,
  mountains,
  ticks: monthTicks,
  whose = "your",
}: {
  /** "your", or a friend's name with "'s", for the headings. */
  whose?: string;
  /** One chart per mountain skied, in the same order as `mountains`. */
  charts: Chart[];
  mountains: MountainTotal[];
  ticks: { x: number; label: string }[];
}) {
  const [index, setIndex] = useState(0);
  const plotRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const el = plotRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(1, Math.round(entry.contentRect.width)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const chart = charts[index];
  if (!chart) return null;
  const name = mountains[index].mountain.name;
  const yTicks = chart.ticks;
  const yMax = yTicks[yTicks.length - 1];
  const hasLine = chart.runs.some((r) => r.length);

  return (
    <figure className="space-y-2" aria-labelledby="snow-chart-title">
      <figcaption id="snow-chart-title" className="text-lg font-semibold">
        Conditions on {whose} days
      </figcaption>
      <p className={`text-sm ${mutedClass}`}>
        Base depth at {name} this season. Dots are {whose} days there.
      </p>
      {mountains.length > 1 && (
        <div
          role="group"
          aria-label="Mountain"
          className="flex flex-wrap gap-2 text-sm"
        >
          {mountains.map((m, i) => (
            <button
              key={m.mountain.id}
              type="button"
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
              className={
                i === index
                  ? "rounded-full bg-foreground px-3 py-1 text-background"
                  : "rounded-full border border-black/20 px-3 py-1 hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
              }
            >
              {m.mountain.name}
            </button>
          ))}
        </div>
      )}
      <div className="flex max-w-2xl gap-2 text-xs">
        <div
          aria-hidden
          className={`relative h-40 w-8 shrink-0 tabular-nums ${mutedClass}`}
        >
          {yTicks.map((t) => (
            <span
              key={t}
              className="absolute right-0 -translate-y-1/2 whitespace-nowrap"
              style={{ top: top(t / yMax) }}
            >
              {t}″
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div ref={plotRef} className="relative mx-1.5 h-40">
            {yTicks.map((t) => (
              <div
                key={t}
                aria-hidden
                className="absolute inset-x-[-6px] h-px"
                style={{
                  top: top(t / yMax),
                  background:
                    t === 0 ? "var(--chart-axis)" : "var(--chart-grid)",
                }}
              />
            ))}
            <svg
              aria-hidden
              viewBox={`0 0 ${width} ${PLOT_HEIGHT}`}
              className="absolute inset-0 size-full overflow-visible"
            >
              {chart.runs
                .filter((r) => r.length > 1)
                .map((r, i) => (
                  <polyline
                    key={i}
                    points={r
                      .map(
                        (p) =>
                          `${(p.x * width).toFixed(1)},${((1 - p.y) * PLOT_HEIGHT).toFixed(1)}`,
                      )
                      .join(" ")}
                    fill="none"
                    stroke="var(--chart-1)"
                    strokeWidth={2}
                    strokeLinejoin="round"
                  />
                ))}
            </svg>
            {chart.runs
              .filter((r) => r.length === 1)
              .map((r, i) => (
                <span
                  key={i}
                  aria-hidden
                  className="absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
                  style={{
                    left: `${r[0].x * 100}%`,
                    top: top(r[0].y),
                    background: "var(--chart-1)",
                  }}
                />
              ))}
            {chart.skiDays.map((d) => {
              const parts = [d.base == null ? "no report" : `base ${d.base}″`];
              if (d.newSnow != null) parts.push(`${d.newSnow}″ new`);
              if (d.rating != null) parts.push(`${d.rating} of 5 stars`);
              const label = `${shortDate(d.day)} at ${name}: ${parts.join(", ")}`;
              return (
                <a
                  key={d.id}
                  href={`#day-${d.day}`}
                  title={label}
                  aria-label={label}
                  className="absolute grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full hover:[&>span]:scale-125"
                  style={{ left: `${d.x * 100}%`, top: top(d.y ?? 0) }}
                >
                  <span
                    className="block size-3 rounded-full transition-transform"
                    style={
                      d.y == null
                        ? {
                            background: "var(--background)",
                            boxShadow: "inset 0 0 0 2px var(--chart-2)",
                          }
                        : {
                            background: "var(--chart-2)",
                            boxShadow: "0 0 0 2px var(--background)",
                          }
                    }
                  />
                </a>
              );
            })}
          </div>
          <div aria-hidden className={`relative mx-1.5 mt-2 h-4 ${mutedClass}`}>
            {monthTicks.map((t) => (
              <span
                key={t.label + t.x}
                className="absolute whitespace-nowrap"
                style={{ left: `${t.x * 100}%` }}
              >
                {t.label}
              </span>
            ))}
          </div>
        </div>
      </div>
      <p
        className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs ${mutedClass}`}
      >
        <span className="flex items-center gap-1">
          <span
            aria-hidden
            className="inline-block h-0.5 w-4"
            style={{ background: "var(--chart-1)" }}
          />
          Base depth
        </span>
        <span className="flex items-center gap-1">
          <span
            aria-hidden
            className="inline-block size-2.5 rounded-full"
            style={{ background: "var(--chart-2)" }}
          />
          {whose === "your" ? "Your" : `${whose}`} days
        </span>
        {!hasLine && <span>No snow reports recorded here this season.</span>}
      </p>
    </figure>
  );
}
