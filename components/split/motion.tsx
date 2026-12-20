"use client";

import { useEffect, useState } from "react";
import type { GoDayScore } from "@ski/core";
import { goDaySummary } from "@/components/go-day";
import { BAND_TEXT } from "@/lib/split/rail";

const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

/**
 * Counts from 0 up to `target` once, after `delay` ms. Renders the target
 * straight away when motion is reduced or the value is missing.
 */
export function useCountUp(
  target: number | null,
  { duration = 1100, delay = 0 }: { duration?: number; delay?: number } = {},
): number | null {
  const [value, setValue] = useState<number | null>(target == null ? null : 0);
  useEffect(() => {
    if (target == null) return;
    const instant = prefersReducedMotion();
    let raf = 0;
    let start = 0;
    const tick = (t: number) => {
      if (!start) start = t;
      const p = instant ? 1 : Math.max(0, (t - start - delay) / duration);
      setValue(target * easeOutExpo(p));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, delay]);
  return target == null ? null : value;
}

/** A number that counts up on mount. `format` turns the in-between value into text. */
export function CountUp({
  value,
  format = (n) => String(Math.round(n)),
  delay,
  fallback = "–",
}: {
  value: number | null;
  format?: (n: number) => string;
  delay?: number;
  fallback?: string;
}) {
  const v = useCountUp(value, { delay });
  return (
    <span className="tabular-nums">{v == null ? fallback : format(v)}</span>
  );
}

/**
 * The go-day score as a ring that sweeps to the score while the number counts
 * up. Tinted by band; dashed track for lower confidence.
 */
export function ScoreRing({
  s,
  size = 112,
  stroke = 9,
  delay = 150,
  showLabel = true,
}: {
  s: GoDayScore | null;
  size?: number;
  stroke?: number;
  delay?: number;
  showLabel?: boolean;
}) {
  const closed = !s || s.label === "Closed";
  const target = closed ? 0 : s.score;
  const v = useCountUp(target, { delay, duration: 1300 }) ?? 0;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const tone = s ? BAND_TEXT[s.label] : BAND_TEXT.Closed;
  const big = size >= 80;
  return (
    <div
      className={`relative inline-grid shrink-0 place-items-center ${tone}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={s ? goDaySummary(s) : "No go-day score"}
      title={s ? goDaySummary(s) : undefined}
    >
      {big && v > 0 && (
        // The glow: a blurred copy of the arc drawn as its own element. A CSS
        // drop-shadow on the SVG arc gets clipped to a box around the ring.
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="pointer-events-none absolute inset-0 -rotate-90 overflow-visible opacity-60 blur-[7px]"
          aria-hidden
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - v / 100)}
          />
        </svg>
      )}
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="absolute inset-0 -rotate-90 overflow-visible"
        aria-hidden
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.15}
          strokeWidth={stroke}
          strokeDasharray={s?.confidence === "low" ? "3 5" : undefined}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v / 100)}
        />
      </svg>
      <div aria-hidden className="relative text-center leading-none">
        <div
          className={`font-semibold tracking-tight text-foreground tabular-nums ${
            big ? "text-4xl" : size >= 44 ? "text-base" : "text-[11px]"
          }`}
        >
          {closed ? (big ? "—" : "–") : Math.round(v)}
        </div>
        {showLabel && big && (
          <div className="mt-1 text-[11px] font-medium tracking-[0.18em] uppercase">
            {s?.label ?? "No data"}
          </div>
        )}
      </div>
    </div>
  );
}
