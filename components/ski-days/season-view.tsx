import Link from "next/link";
import { deleteSkiDay } from "@/app/ski-days/actions";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { mutedClass } from "@/components/admin/ui";
import {
  formatCount,
  formatDepthRange,
  formatInches,
  shortDate,
} from "@/lib/dashboard/format";
import { seasonCalendar } from "@/lib/ski-days/calendar";
import { friendTotals } from "@/lib/ski-days/friends";
import { ratingsSeries } from "@/lib/ski-days/ratings";
import { snowChart, type SnowDay } from "@/lib/ski-days/snow";
import {
  seasonLabel,
  seasonTotals,
  withConditions,
  type DayConditions,
  type MountainRef,
  type SkiDayRow,
} from "@/lib/ski-days/season";
import { DaysByMountainChart } from "./days-by-mountain-chart";
import { FriendsChart } from "./friends-chart";
import { RatingsChart } from "./ratings-chart";
import { SeasonCalendar } from "./season-calendar";
import { SnowChart } from "./snow-chart";
import { RATING_LABELS, SkiDayForm } from "./ski-day-form";

function Stars({ rating }: { rating: number | null }) {
  if (rating == null) return null;
  return (
    <span aria-label={`${rating} of 5 stars, ${RATING_LABELS[rating]}`}>
      <span aria-hidden="true">
        {"★".repeat(rating)}
        <span className="opacity-30">{"★".repeat(5 - rating)}</span>
      </span>
    </span>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className={`text-xs uppercase tracking-wide ${mutedClass}`}>
        {label}
      </dt>
      <dd className="text-2xl font-semibold">{value}</dd>
    </div>
  );
}

function ConditionsLine({ c }: { c: DayConditions | null }) {
  if (!c)
    return <p className={`text-sm ${mutedClass}`}>No conditions recorded.</p>;
  const parts = [
    `Lifts ${formatCount(c.lifts_open, c.lifts_total)}`,
    `Trails ${formatCount(c.trails_open, c.trails_total)}`,
    `Base ${formatDepthRange(c.base_depth_min_in, c.base_depth_max_in)}`,
    `New ${formatInches(c.new_snow_24h_in)}`,
  ];
  if (c.surface_primary) parts.push(c.surface_primary);
  return <p className={`text-sm ${mutedClass}`}>{parts.join(" · ")}</p>;
}

/** "My season": totals by mountain and every logged day with its conditions. */
export function SeasonView({
  season,
  seasons,
  today,
  days,
  mountains,
  conditions,
  snow = [],
  everyone = [],
  names = [],
  me = "",
  readOnly = false,
  basePath = "/season",
  ownerName,
}: {
  /** A friend's season: no edit or delete, no friends comparison. */
  readOnly?: boolean;
  /** Where the season links point (a friend's page passes its own path). */
  basePath?: string;
  /** The friend's name, for the empty message. */
  ownerName?: string;
  season: number;
  /** Seasons to link to, newest first. */
  seasons: number[];
  today: string;
  days: SkiDayRow[];
  mountains: MountainRef[];
  conditions: DayConditions[];
  /** Season-long snow reports at the mountains skied. */
  snow?: SnowDay[];
  /** Every member's days this season, for the friends comparison. */
  everyone?: { user_id: string; mountain_id: number; day: string }[];
  names?: { user_id: string; display_name: string }[];
  /** The signed-in user's id. */
  me?: string;
}) {
  const totals = seasonTotals(days, mountains);
  const byId = new Map(mountains.map((m) => [m.id, m]));
  const known = days.filter((d) => byId.has(d.mountain_id));
  const list = withConditions(known, conditions);
  const calendar = seasonCalendar(season, known, today);
  const ratings = ratingsSeries(known, calendar.first, calendar.last);

  return (
    <div className="space-y-8">
      {seasons.length > 1 && (
        <nav aria-label="Seasons" className="flex flex-wrap gap-2 text-sm">
          {seasons.map((y) => (
            <Link
              key={y}
              href={y === seasons[0] ? basePath : `${basePath}?season=${y}`}
              aria-current={y === season ? "page" : undefined}
              className={
                y === season
                  ? "rounded-full bg-foreground px-3 py-1 text-background"
                  : "rounded-full border border-black/20 px-3 py-1 hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
              }
            >
              {seasonLabel(y)}
            </Link>
          ))}
        </nav>
      )}

      <dl className="grid grid-cols-3 gap-4">
        <Stat label="Days" value={String(totals.totalDays)} />
        <Stat label="Mountains" value={String(totals.mountains)} />
        <Stat
          label="Avg rating"
          value={totals.avgRating == null ? "–" : totals.avgRating.toFixed(1)}
        />
      </dl>

      {totals.totalDays === 0 && readOnly ? (
        <p className={mutedClass}>
          {ownerName ?? "They"} logged no days in {seasonLabel(season)}.
        </p>
      ) : totals.totalDays === 0 ? (
        <p className={mutedClass}>
          No days logged in {seasonLabel(season)}. Open a{" "}
          <Link href="/" className="underline underline-offset-2">
            mountain
          </Link>{" "}
          and press “I skied here today”.
        </p>
      ) : (
        <>
          <DaysByMountainChart totals={totals.byMountain} />

          <SeasonCalendar
            calendar={calendar}
            mountains={mountains}
            today={today}
          />

          <RatingsChart series={ratings} mountains={mountains} />

          <SnowChart
            whose={readOnly ? (ownerName ? `${ownerName}’s` : "their") : "your"}
            charts={totals.byMountain.map((t) =>
              snowChart(
                t.mountain.id,
                snow,
                known,
                calendar.first,
                calendar.last,
              ),
            )}
            mountains={totals.byMountain}
            ticks={ratings.ticks}
          />

          {!readOnly && (
            <FriendsChart
              totals={friendTotals(everyone, names, me)}
              myName={names.find((n) => n.user_id === me)?.display_name ?? null}
            />
          )}

          <section className="space-y-2">
            <h2 className="text-lg font-semibold">By mountain</h2>
            <table className="w-full text-sm">
              <thead className={`text-left ${mutedClass}`}>
                <tr>
                  <th className="py-1 font-normal">Mountain</th>
                  <th className="py-1 text-right font-normal">Days</th>
                  <th className="py-1 text-right font-normal">Avg rating</th>
                  <th className="py-1 text-right font-normal">Last</th>
                </tr>
              </thead>
              <tbody>
                {totals.byMountain.map((t) => (
                  <tr
                    key={t.mountain.id}
                    className="border-t border-black/10 dark:border-white/10"
                  >
                    <td className="py-2">
                      <Link
                        href={`/m/${t.mountain.slug}`}
                        className="hover:underline"
                      >
                        {t.mountain.name}
                      </Link>
                    </td>
                    <td className="py-2 text-right">{t.days}</td>
                    <td className="py-2 text-right">
                      {t.avgRating == null ? "–" : t.avgRating.toFixed(1)}
                    </td>
                    <td className="py-2 text-right">{shortDate(t.lastDay)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Days</h2>
            <ul className="space-y-3">
              {list.map((d, i) => {
                const m = byId.get(d.mountain_id)!;
                const firstOfDay = list[i - 1]?.day !== d.day;
                return (
                  <li
                    key={d.id}
                    id={firstOfDay ? `day-${d.day}` : undefined}
                    className="scroll-mt-4 space-y-1 rounded-xl border border-black/10 p-4 dark:border-white/15"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-medium">
                        {shortDate(d.day)}, {d.day.slice(0, 4)} ·{" "}
                        <Link href={`/m/${m.slug}`} className="hover:underline">
                          {m.name}
                        </Link>
                      </h3>
                      <Stars rating={d.rating} />
                    </div>
                    <ConditionsLine c={d.conditions} />
                    {d.note && (
                      <p className="whitespace-pre-line text-sm">{d.note}</p>
                    )}
                    {!readOnly && (
                      <div className="flex flex-wrap items-start gap-3 pt-1">
                        <details className="flex-1">
                          <summary className="cursor-pointer text-sm underline-offset-2 hover:underline">
                            Edit
                          </summary>
                          <div className="pt-3">
                            <SkiDayForm
                              mountainId={d.mountain_id}
                              today={today}
                              editing={d}
                            />
                          </div>
                        </details>
                        <form action={deleteSkiDay}>
                          <input type="hidden" name="id" value={d.id} />
                          <ConfirmButton
                            confirm={`Delete your ${m.name} day on ${shortDate(d.day)}?`}
                            label={`Delete ${m.name} on ${shortDate(d.day)}`}
                          >
                            Delete
                          </ConfirmButton>
                        </form>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
