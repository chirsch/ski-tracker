import Link from "next/link";
import type {
  GoDayDay,
  GoDayFactorKey,
  GoDayLabel,
  GoDayScore,
} from "@ski/core";
import { dayLabel } from "@/lib/dashboard/format";

const muted = "text-black/60 dark:text-white/60";

const TONE: Record<GoDayLabel, string> = {
  Epic: "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-black",
  Great:
    "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100",
  Good: "bg-sky-100 text-sky-900 dark:bg-sky-900/50 dark:text-sky-100",
  Fair: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200",
  Poor: "bg-black/5 text-black/70 dark:bg-white/10 dark:text-white/70",
  Closed: "bg-black/5 text-black/60 dark:bg-white/10 dark:text-white/60",
};

/** Accessible one-line summary, also used as the badge's tooltip. */
export function goDaySummary(s: GoDayScore): string {
  const head =
    s.label === "Closed"
      ? "Go-day score: closed"
      : `Go-day score ${s.score} of 100, ${s.label.toLowerCase()}`;
  const why = s.reasons.map((r) => r.text).join("; ");
  const conf = s.confidence === "low" ? " (forecast, lower confidence)" : "";
  return `${head}${conf}${why ? `. ${why}.` : "."}`;
}

/** Score and band as a small pill. A dashed outline marks lower confidence. */
export function GoDayBadge({
  s,
  size = "md",
}: {
  s: GoDayScore;
  size?: "sm" | "md";
}) {
  const low = s.confidence === "low";
  return (
    <span
      title={goDaySummary(s)}
      className={`inline-flex items-baseline gap-1 rounded-full font-medium whitespace-nowrap tabular-nums ${TONE[s.label]} ${
        size === "sm" ? "px-2 py-0.5 text-xs" : "px-2.5 py-0.5 text-sm"
      } ${low ? "outline-1 outline-offset-1 outline-black/40 outline-dashed dark:outline-white/50" : ""}`}
    >
      <span className="sr-only">{goDaySummary(s)}</span>
      {s.label === "Closed" ? (
        <span aria-hidden>Closed</span>
      ) : (
        <>
          <span aria-hidden className="font-semibold">
            {s.score}
          </span>
          <span aria-hidden className="opacity-80">
            {s.label}
          </span>
        </>
      )}
    </span>
  );
}

/** Link to the page that explains the score. */
export function GoScoreLink() {
  return (
    <Link href="/go-score" className="underline underline-offset-2">
      How the score works
    </Link>
  );
}

/** The top reasons as a short list, ▲ for helping and ▼ for hurting. */
export function GoDayReasons({ s }: { s: GoDayScore }) {
  if (s.reasons.length === 0) return null;
  return (
    <ul className="space-y-0.5 text-xs">
      {s.reasons.map((r) => (
        <li key={r.text} className="flex gap-1">
          <span
            aria-hidden
            className={
              r.tone === "good"
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-amber-700 dark:text-amber-400"
            }
          >
            {r.tone === "good" ? "▲" : "▼"}
          </span>
          <span>{r.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** Detail page: one column per day for the next week, with its top reasons. */
export function GoDayWeek({
  days,
  today,
}: {
  days: readonly GoDayDay[];
  today: string;
}) {
  const scored = days.filter((d) => d.score);
  return (
    <section aria-labelledby="go-day" className="space-y-2">
      <h2 id="go-day" className="text-xl font-semibold">
        Go-day score
      </h2>
      {scored.length === 0 ? (
        <p className={`text-sm ${muted}`}>Not enough data to score yet.</p>
      ) : (
        <>
          <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {scored.map((d) => (
              <li
                key={d.date}
                className="space-y-1.5 rounded-lg border border-black/10 p-2 dark:border-white/10"
              >
                <div className={`text-xs ${muted}`}>
                  {dayLabel(d.date, today)}
                </div>
                <GoDayBadge s={d.score!} />
                <GoDayReasons s={d.score!} />
              </li>
            ))}
          </ol>
          <p className={`text-xs ${muted}`}>
            0–100 from new snow, terrain open, temperature, wind and surface.
            Days after today use the forecast and today&apos;s terrain, so
            they&apos;re less certain (dashed outline). <GoScoreLink />
          </p>
          {scored[0].date === today && scored[0].score!.factors.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer">
                How today&apos;s score adds up
              </summary>
              <div className="mt-2 max-w-xl">
                <GoDayBreakdown s={scored[0].score!} />
              </div>
            </details>
          )}
        </>
      )}
    </section>
  );
}

export const FACTOR_NAMES: Record<GoDayFactorKey, string> = {
  freshSnow: "New snow",
  terrain: "Terrain open",
  temperature: "Temperature",
  wind: "Wind",
  snowFalling: "Snow during the day",
  surface: "Surface",
};

/** One row per factor that had data: how good it was and how much it added. */
export function GoDayBreakdown({ s }: { s: GoDayScore }) {
  const used = s.factors.reduce((a, f) => a + f.weight, 0);
  const average = s.factors.reduce((a, f) => a + f.weight * f.value, 0) / used;
  return (
    <div className="space-y-2">
      <table className="w-full text-sm">
        <thead className={`text-left text-xs ${muted}`}>
          <tr>
            <th className="py-1 pr-3 font-normal">Factor</th>
            <th className="py-1 pr-3 font-normal">Rating</th>
            <th className="py-1 pr-3 text-right font-normal">Weight</th>
            <th className="py-1 text-right font-normal">Points</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {s.factors.map((f) => (
            <tr
              key={f.key}
              className="border-t border-black/10 dark:border-white/10"
            >
              <td className="py-1 pr-3">
                <div>{FACTOR_NAMES[f.key]}</div>
                <div className={`text-xs ${muted}`}>{f.text}</div>
              </td>
              <td className="py-1 pr-3">{Math.round(f.value * 100)} / 100</td>
              <td className="py-1 pr-3 text-right">
                {Math.round((f.weight / used) * 100)}%
              </td>
              <td className="py-1 text-right">
                {((f.weight * f.value * 100) / used).toFixed(1)}
              </td>
            </tr>
          ))}
          <tr className="border-t border-black/20 font-medium dark:border-white/20">
            <td className="py-1 pr-3" colSpan={3}>
              Weighted average
            </td>
            <td className="py-1 text-right">{(average * 100).toFixed(1)}</td>
          </tr>
          {s.penalties.map((p) => (
            <tr key={p.key}>
              <td className="py-1 pr-3" colSpan={3}>
                {p.text}
              </td>
              <td className="py-1 text-right">× {p.multiplier}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="flex items-center gap-2 text-sm">
        Score: <GoDayBadge s={s} size="sm" />
      </p>
    </div>
  );
}
