import { WeatherIcon } from "@/components/dashboard/weather-icon";
import { dayLabel, formatInches, formatTemp } from "@/lib/dashboard/format";
import type { DetailForecastDay, ForecastCell } from "@/lib/mountain/types";

const muted = "text-black/60 dark:text-white/60";

function HiLo({ c }: { c: ForecastCell | null }) {
  if (!c) return <span className={muted}>–</span>;
  return (
    <span className="whitespace-nowrap tabular-nums">
      {formatTemp(c.hiF)}
      <span className={muted}> / {formatTemp(c.loF)}</span>
    </span>
  );
}

function Snow({ c }: { c: ForecastCell | null }) {
  if (!c || c.snowfallIn == null) return <span className={muted}>–</span>;
  return (
    <span
      className={
        c.snowfallIn > 0 ? "font-medium text-sky-700 dark:text-sky-300" : muted
      }
    >
      {formatInches(c.snowfallIn)}
    </span>
  );
}

function pct(n: number | null) {
  return n == null ? "–" : `${Math.round(n)}%`;
}

function mph(n: number | null) {
  return n == null ? "–" : `${Math.round(n)} mph`;
}

/** Seven days at base and summit, from the newest Open-Meteo fetch. */
export function ForecastTable({
  days,
  today,
  baseElevFt,
  summitElevFt,
}: {
  days: readonly DetailForecastDay[];
  today: string;
  baseElevFt: number;
  summitElevFt: number;
}) {
  return (
    <section aria-labelledby="forecast" className="space-y-2">
      <h2 id="forecast" className="text-xl font-semibold">
        7-day forecast
      </h2>
      {days.length === 0 ? (
        <p className={`text-sm ${muted}`}>No forecast yet.</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-black/10 align-bottom dark:border-white/10">
                <th className="py-1.5 pr-4 font-medium">Day</th>
                <th className="py-1.5 pr-4 font-medium">
                  Base{" "}
                  <span className={`font-normal ${muted}`}>
                    {baseElevFt.toLocaleString("en-US")} ft
                  </span>
                </th>
                <th className="py-1.5 pr-4 font-medium">
                  Summit{" "}
                  <span className={`font-normal ${muted}`}>
                    {summitElevFt.toLocaleString("en-US")} ft
                  </span>
                </th>
                <th className="py-1.5 pr-4 font-medium">Snow base / summit</th>
                <th className="py-1.5 pr-4 font-medium">Precip</th>
                <th className="py-1.5 pr-4 font-medium">Summit wind</th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => {
                const code =
                  d.summit?.weatherCode ?? d.base?.weatherCode ?? null;
                return (
                  <tr
                    key={d.date}
                    className="border-b border-black/5 dark:border-white/5"
                  >
                    <td className="py-1.5 pr-4 whitespace-nowrap">
                      <span className="inline-block w-6 text-center">
                        <WeatherIcon code={code} />
                      </span>{" "}
                      {dayLabel(d.date, today)}
                    </td>
                    <td className="py-1.5 pr-4">
                      <HiLo c={d.base} />
                    </td>
                    <td className="py-1.5 pr-4">
                      <HiLo c={d.summit} />
                    </td>
                    <td className="py-1.5 pr-4 whitespace-nowrap tabular-nums">
                      <Snow c={d.base} />
                      <span className={muted}> / </span>
                      <Snow c={d.summit} />
                    </td>
                    <td className="py-1.5 pr-4 tabular-nums">
                      {pct(d.base?.precipProb ?? d.summit?.precipProb ?? null)}
                    </td>
                    <td className="py-1.5 pr-4 whitespace-nowrap tabular-nums">
                      {mph(d.summit?.windMaxMph ?? null)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
