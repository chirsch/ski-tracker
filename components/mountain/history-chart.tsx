"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { niceTicks, segments } from "@/lib/mountain/history";

export type SeriesTone = "1" | "2" | "3" | "4" | "past";

export interface ChartSeries {
  id: string;
  label: string;
  tone: SeriesTone;
  values: (number | null)[];
  /** Optional low end of a range (for example base depth min); `values` is the high end. */
  low?: (number | null)[];
}

export interface HistoryChartProps {
  title: string;
  /** One line under the title saying what is plotted. */
  caption?: string;
  /** Appended to every value, for example "in" or "°F". */
  unit: string;
  days: string[];
  kind: "line" | "bar";
  series: ChartSeries[];
  /** Start the y axis at zero (counts, depths, snowfall). */
  zeroBased?: boolean;
  /** Whole-number ticks, for counts. */
  integer?: boolean;
  /** A hairline reference, for example freezing at 32°F. */
  reference?: { value: number; label: string };
}

const TONE_VAR: Record<SeriesTone, string> = {
  "1": "var(--chart-1)",
  "2": "var(--chart-2)",
  "3": "var(--chart-3)",
  "4": "var(--chart-4)",
  past: "var(--chart-past)",
};

const HEIGHT = 200;
const BAND_OPACITY = 0.22;

/**
 * The line a series draws: its high value, or its low value on days that
 * report only one end of a range.
 */
export function lineValues(s: ChartSeries): (number | null)[] {
  if (!s.low) return s.values;
  return s.values.map((v, i) => v ?? s.low![i] ?? null);
}

/** The high value on days that report a real range (both ends, and different). */
export function rangeMask(s: ChartSeries): (number | null)[] {
  if (!s.low) return s.values.map(() => null);
  return s.values.map((v, i) => {
    const lo = s.low![i];
    return v != null && lo != null && lo !== v ? v : null;
  });
}
const M = { top: 12, right: 12, bottom: 24, left: 40 };
const BAR_MAX = 24;
const GAP = 2;

function fmt(v: number | null, unit: string): string {
  if (v == null) return "No report";
  const n = Number.isInteger(v) ? String(v) : v.toFixed(1);
  return unit ? `${n}${unit.startsWith("°") ? "" : " "}${unit}` : n;
}

function rangeFmt(lo: number | null, hi: number | null, unit: string) {
  if (lo == null || hi == null || lo === hi) return fmt(hi ?? lo, unit);
  const n = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  return `${n(lo)}–${n(hi)} ${unit}`;
}

const dayFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const longDayFmt = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const shortDay = (d: string) => dayFmt.format(new Date(`${d}T00:00:00Z`));
const longDay = (d: string) => longDayFmt.format(new Date(`${d}T00:00:00Z`));

/** Rounded top, square bottom: a column growing from the baseline. */
function columnPath(x: number, w: number, yTop: number, yBase: number) {
  const h = yBase - yTop;
  if (h <= 0) return "";
  const r = Math.min(4, w / 2, h);
  return [
    `M${x},${yBase}`,
    `V${yTop + r}`,
    `Q${x},${yTop} ${x + r},${yTop}`,
    `H${x + w - r}`,
    `Q${x + w},${yTop} ${x + w},${yTop + r}`,
    `V${yBase}`,
    "Z",
  ].join(" ");
}

/**
 * One history measure over a run of days. Missing days are gaps: lines break
 * there and a lone day is drawn as a dot, so nothing is interpolated.
 * Hover or arrow keys show a day's values; the table below lists them all.
 */
export function HistoryChart({
  title,
  caption,
  unit,
  days,
  kind,
  series,
  zeroBased = false,
  integer = false,
  reference,
}: HistoryChartProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  const titleId = useId();

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(240, Math.round(entry.contentRect.width)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const all = series.flatMap((s) => [...s.values, ...(s.low ?? [])]);
  const known = all.filter((v): v is number => v != null);
  const hasData = known.length > 0;

  const n = days.length;
  const innerW = width - M.left - M.right;
  const innerH = HEIGHT - M.top - M.bottom;
  const band = innerW / Math.max(n, 1);
  const cx = (i: number) => M.left + band * (i + 0.5);

  let lo = hasData ? Math.min(...known) : 0;
  let hi = hasData ? Math.max(...known) : 1;
  if (zeroBased) lo = Math.min(0, lo);
  if (reference && hasData && kind === "line") {
    // Only pull the reference into view when the data is near it.
    const span = Math.max(hi - lo, 10);
    if (reference.value >= lo - span && reference.value <= hi + span) {
      lo = Math.min(lo, reference.value);
      hi = Math.max(hi, reference.value);
    }
  }
  const ticks = niceTicks(lo, hi, 4, integer);
  const y0 = ticks[0]!;
  const y1 = ticks[ticks.length - 1]!;
  const y = (v: number) =>
    M.top + innerH - ((v - y0) / (y1 - y0 || 1)) * innerH;
  const baseline = y(Math.max(y0, Math.min(0, y1)));

  const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, innerW / 72)));
  const xLabels = days
    .map((d, i) => ({ d, i }))
    .filter(({ i }) => (n - 1 - i) % labelEvery === 0);

  function indexAt(clientX: number, target: Element) {
    const rect = target.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * width;
    const i = Math.floor((x - M.left) / band);
    return Math.max(0, Math.min(n - 1, i));
  }
  function onMove(e: PointerEvent<SVGRectElement>) {
    setActive(indexAt(e.clientX, e.currentTarget));
  }
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const step = e.key === "ArrowRight" ? 1 : -1;
      setActive((a) =>
        Math.max(0, Math.min(n - 1, (a ?? (step > 0 ? -1 : n)) + step)),
      );
    } else if (e.key === "Escape") {
      setActive(null);
    }
  }

  const seriesValue = (s: ChartSeries, i: number) =>
    s.low
      ? rangeFmt(s.low[i] ?? null, s.values[i] ?? null, unit)
      : fmt(s.values[i] ?? null, unit);

  const nBars = series.length;
  const barW = Math.max(
    2,
    Math.min(BAR_MAX, (band * 0.7 - GAP * (nBars - 1)) / nBars),
  );

  return (
    <figure className="space-y-2" aria-labelledby={titleId}>
      <figcaption>
        <h3 id={titleId} className="font-semibold">
          {title}
        </h3>
        {caption && (
          <p className="text-sm text-black/60 dark:text-white/60">{caption}</p>
        )}
      </figcaption>

      {series.length > 1 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-hidden>
          {series.map((s) => (
            <li key={s.id} className="flex items-center gap-1.5">
              <span
                className="inline-block h-0.5 w-4 rounded"
                style={{
                  background: TONE_VAR[s.tone],
                  height: kind === "bar" ? 10 : 2,
                  width: kind === "bar" ? 10 : 16,
                }}
              />
              {s.label}
            </li>
          ))}
        </ul>
      )}

      <div
        ref={wrapRef}
        className="relative w-full rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        tabIndex={hasData ? 0 : -1}
        role="img"
        aria-label={`${title}. ${hasData ? "Use the left and right arrow keys to read each day, or open the table below." : "No data for this range."}`}
        onKeyDown={onKey}
        onBlur={() => setActive(null)}
      >
        <svg
          width={width}
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          className="block max-w-full overflow-visible"
          aria-hidden
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={M.left}
                x2={width - M.right}
                y1={y(t)}
                y2={y(t)}
                style={{ stroke: "var(--chart-grid)" }}
                strokeWidth={1}
              />
              <text
                x={M.left - 6}
                y={y(t)}
                dy="0.32em"
                textAnchor="end"
                className="fill-black/60 text-[11px] tabular-nums dark:fill-white/60"
              >
                {t}
              </text>
            </g>
          ))}

          {reference &&
            hasData &&
            reference.value > y0 &&
            reference.value < y1 && (
              <g>
                <line
                  x1={M.left}
                  x2={width - M.right}
                  y1={y(reference.value)}
                  y2={y(reference.value)}
                  style={{ stroke: "var(--chart-axis)" }}
                  strokeWidth={1}
                />
                <text
                  x={width - M.right}
                  y={y(reference.value) - 4}
                  textAnchor="end"
                  className="fill-black/60 text-[11px] dark:fill-white/60"
                >
                  {reference.label}
                </text>
              </g>
            )}

          <line
            x1={M.left}
            x2={width - M.right}
            y1={baseline}
            y2={baseline}
            style={{ stroke: "var(--chart-axis)" }}
            strokeWidth={1}
          />

          {xLabels.map(({ d, i }) => (
            <text
              key={d}
              x={cx(i)}
              y={HEIGHT - 6}
              textAnchor="middle"
              className="fill-black/60 text-[11px] dark:fill-white/60"
            >
              {shortDay(d)}
            </text>
          ))}

          {kind === "bar" &&
            series.map((s, si) =>
              s.values.map((v, i) => {
                if (v == null || v <= 0) return null;
                const x =
                  cx(i) -
                  (nBars * barW + GAP * (nBars - 1)) / 2 +
                  si * (barW + GAP);
                return (
                  <path
                    key={`${s.id}-${i}`}
                    d={columnPath(x, barW, y(v), baseline)}
                    style={{ fill: TONE_VAR[s.tone] }}
                  />
                );
              }),
            )}

          {kind === "line" &&
            series.map((s) => {
              const top = lineValues(s);
              const segs = segments(top);
              const ranged = rangeMask(s);
              const bands = segments(ranged);
              return (
                <g key={s.id}>
                  {bands.map((seg) => {
                    if (seg.length === 1) {
                      // A lone day with a range: a short capsule from min to max.
                      const i = seg[0]![0];
                      const yHi = y(s.values[i]!);
                      const yLo = y(s.low![i]!);
                      const w = Math.min(10, Math.max(4, band * 0.5));
                      return (
                        <rect
                          key={`band-${i}`}
                          data-range-day
                          x={cx(i) - w / 2}
                          y={yHi}
                          width={w}
                          height={Math.max(0, yLo - yHi)}
                          rx={w / 2}
                          style={{ fill: TONE_VAR[s.tone] }}
                          fillOpacity={BAND_OPACITY}
                        />
                      );
                    }
                    const upper = seg.map(([i, v]) => `${cx(i)},${y(v)}`);
                    const lower = [...seg]
                      .reverse()
                      .map(([i]) => `${cx(i)},${y(s.low![i]!)}`);
                    return (
                      <g key={`band-${seg[0]![0]}`}>
                        <polygon
                          data-range-band
                          points={[...upper, ...lower].join(" ")}
                          style={{ fill: TONE_VAR[s.tone] }}
                          fillOpacity={BAND_OPACITY}
                        />
                        <polyline
                          points={[...lower].reverse().join(" ")}
                          fill="none"
                          style={{ stroke: TONE_VAR[s.tone] }}
                          strokeOpacity={0.5}
                          strokeWidth={1}
                        />
                      </g>
                    );
                  })}
                  {segs.map((seg) =>
                    seg.length > 1 ? (
                      <polyline
                        key={`line-${seg[0]![0]}`}
                        points={seg
                          .map(([i, v]) => `${cx(i)},${y(v)}`)
                          .join(" ")}
                        fill="none"
                        style={{ stroke: TONE_VAR[s.tone] }}
                        strokeWidth={2}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    ) : (
                      <circle
                        key={`dot-${seg[0]![0]}`}
                        data-lone-day
                        cx={cx(seg[0]![0])}
                        cy={y(seg[0]![1])}
                        r={4}
                        style={{
                          fill: TONE_VAR[s.tone],
                          stroke: "var(--background)",
                        }}
                        strokeWidth={2}
                      />
                    ),
                  )}
                </g>
              );
            })}

          {active != null && (
            <g pointerEvents="none">
              <line
                x1={cx(active)}
                x2={cx(active)}
                y1={M.top}
                y2={M.top + innerH}
                style={{ stroke: "var(--chart-axis)" }}
                strokeWidth={1}
              />
              {kind === "line" &&
                series.flatMap((s) => {
                  const v = lineValues(s)[active];
                  if (v == null) return [];
                  const lowV =
                    rangeMask(s)[active] != null ? s.low![active]! : null;
                  return [v, lowV]
                    .filter((p): p is number => p != null)
                    .map((p, k) => (
                      <circle
                        key={`${s.id}-${k}`}
                        cx={cx(active)}
                        cy={y(p)}
                        r={k === 0 ? 4 : 3}
                        style={{
                          fill: TONE_VAR[s.tone],
                          stroke: "var(--background)",
                        }}
                        strokeWidth={2}
                      />
                    ));
                })}
            </g>
          )}

          {hasData && (
            <rect
              x={M.left}
              y={M.top}
              width={innerW}
              height={innerH}
              fill="transparent"
              onPointerMove={onMove}
              onPointerDown={onMove}
              onPointerLeave={() => setActive(null)}
            />
          )}
        </svg>

        {!hasData && (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-black/60 dark:text-white/60">
            No data for this range yet
          </p>
        )}

        {active != null && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 min-w-36 rounded-md border border-black/10 bg-background px-2.5 py-1.5 text-sm shadow-sm dark:border-white/15"
            style={
              cx(active) > width / 2
                ? { right: width - cx(active) + 8 }
                : { left: cx(active) + 8 }
            }
          >
            <div className="font-medium">{longDay(days[active]!)}</div>
            {series.map((s) => (
              <div key={s.id} className="flex items-center gap-1.5">
                <span
                  className="inline-block size-2 rounded-full"
                  style={{ background: TONE_VAR[s.tone] }}
                />
                {series.length > 1 && (
                  <span className="text-black/60 dark:text-white/60">
                    {s.label}
                  </span>
                )}
                <span className="ml-auto tabular-nums">
                  {seriesValue(s, active)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {hasData && (
        <details className="text-sm">
          <summary className="cursor-pointer text-black/60 dark:text-white/60">
            Show as table
          </summary>
          <div className="mt-2 max-h-64 overflow-auto">
            <table className="w-full text-left tabular-nums">
              <thead>
                <tr className="border-b border-black/10 dark:border-white/10">
                  <th className="py-1 pr-4 font-medium">Day</th>
                  {series.map((s) => (
                    <th key={s.id} className="py-1 pr-4 font-medium">
                      {s.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {days
                  .map((d, i) => ({ d, i }))
                  .reverse()
                  .map(({ d, i }) => (
                    <tr
                      key={d}
                      className="border-b border-black/5 dark:border-white/5"
                    >
                      <td className="py-1 pr-4">{longDay(d)}</td>
                      {series.map((s) => (
                        <td key={s.id} className="py-1 pr-4">
                          {seriesValue(s, i)}
                        </td>
                      ))}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </figure>
  );
}
