import { formatInches, shortDate } from "@/lib/dashboard/format";
import {
  ACCURACY_LEADS,
  ACCURACY_WINDOW_DAYS,
  accuracyStats,
  type ErrorStats,
  formatSignedInches,
  formatSignedTemp,
  hasAnyStats,
  type HitRate,
  MIN_DAYS_FOR_STATS,
  recentAccuracy,
  SNOW_DAY_IN,
} from "@/lib/mountain/accuracy";
import type { AccuracyRow } from "@/lib/mountain/types";

const muted = "text-black/60 dark:text-white/60";
const th = "py-1.5 pr-4 font-medium";
const td = "py-1.5 pr-4 tabular-nums";

function leadLabel(lead: number) {
  return lead === 1 ? "1 day out" : `${lead} days out`;
}

function Err({
  s,
  format,
}: {
  s: ErrorStats | null;
  format: (n: number) => string;
}) {
  if (!s) return <span className={muted}>–</span>;
  return (
    <span className="whitespace-nowrap">
      {format(s.meanError)}
      <span className={muted}> · {s.n} days</span>
    </span>
  );
}

function Hits({ h }: { h: HitRate | null }) {
  if (!h) return <span className={muted}>–</span>;
  return (
    <span className="whitespace-nowrap">
      {Math.round(h.rate * 100)}%
      <span className={muted}>
        {" "}
        · {h.hits} of {h.n}
      </span>
    </span>
  );
}

function Inches({ n }: { n: number | null }) {
  return n == null ? <span className={muted}>–</span> : <>{formatInches(n)}</>;
}

/**
 * How Open-Meteo's summit forecast compared with what happened, over the last
 * ACCURACY_WINDOW_DAYS days: error stats by lead time and the recent days.
 */
export function ForecastAccuracySection({
  rows,
  today,
  summitElevFt,
}: {
  rows: readonly AccuracyRow[];
  today: string;
  summitElevFt: number;
}) {
  const stats = accuracyStats(rows, "summit", today);
  const recent = recentAccuracy(rows, "summit", today);
  const anyStats = hasAnyStats(stats);

  return (
    <section aria-labelledby="accuracy" className="space-y-3">
      <h2 id="accuracy" className="text-xl font-semibold">
        Forecast vs actual
      </h2>
      <p className={`text-sm ${muted}`}>
        Open-Meteo&apos;s summit forecast (
        {summitElevFt.toLocaleString("en-US")} ft) against the snow the resort
        reported the next morning and Open-Meteo&apos;s own end-of-day numbers,
        over the last {ACCURACY_WINDOW_DAYS} days. Error is forecast minus
        actual, so + means the forecast ran high.
      </p>

      {recent.length === 0 ? (
        <p className={`text-sm ${muted}`}>
          Not enough data yet. This fills in once a few days have passed with
          forecasts and resort reports.
        </p>
      ) : (
        <>
          {anyStats ? (
            <div className="relative overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">
                  Mean forecast error by lead time
                </caption>
                <thead>
                  <tr className="border-b border-black/10 align-bottom dark:border-white/10">
                    <th className={th}>Lead</th>
                    <th className={th}>Snow vs resort</th>
                    <th className={th}>
                      Snow day right{" "}
                      <span className={`font-normal ${muted}`}>
                        ≥ {SNOW_DAY_IN} in
                      </span>
                    </th>
                    <th className={th}>Snow vs model</th>
                    <th className={th}>High temp vs model</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.map((s) => (
                    <tr
                      key={s.lead}
                      className="border-b border-black/5 dark:border-white/5"
                    >
                      <th scope="row" className={`${th} whitespace-nowrap`}>
                        {leadLabel(s.lead)}
                      </th>
                      <td className={td}>
                        <Err s={s.snowVsReported} format={formatSignedInches} />
                      </td>
                      <td className={td}>
                        <Hits h={s.snowDay} />
                      </td>
                      <td className={td}>
                        <Err s={s.snowVsModel} format={formatSignedInches} />
                      </td>
                      <td className={td}>
                        <Err s={s.hiVsModel} format={formatSignedTemp} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={`text-sm ${muted}`}>
              Not enough data for error stats yet: they need{" "}
              {MIN_DAYS_FOR_STATS} days with both a forecast and an actual.
            </p>
          )}

          <div className="relative overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                Forecast and actual snowfall for recent days
              </caption>
              <thead>
                <tr className="border-b border-black/10 align-bottom dark:border-white/10">
                  <th className={th}>Day</th>
                  {ACCURACY_LEADS.map((l) => (
                    <th key={l} className={th}>
                      {leadLabel(l)}
                    </th>
                  ))}
                  <th className={th}>Resort reported</th>
                  <th className={th}>Model</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((d) => (
                  <tr
                    key={d.day}
                    className="border-b border-black/5 dark:border-white/5"
                  >
                    <th
                      scope="row"
                      className={`${th} whitespace-nowrap font-normal`}
                    >
                      {shortDate(d.day)}
                    </th>
                    {ACCURACY_LEADS.map((l) => (
                      <td key={l} className={td}>
                        <Inches n={d.forecast[l]} />
                      </td>
                    ))}
                    <td className={`${td} font-medium`}>
                      <Inches n={d.reported} />
                    </td>
                    <td className={td}>
                      <Inches n={d.model} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
