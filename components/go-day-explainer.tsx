// Explains the go-day score to users. Every number here comes from the
// constants in @ski/core, so the explanation can't drift from the maths.

import {
  GO_DAY_BANDS,
  GO_DAY_DEFAULTS,
  goDayScore,
  type GoDayFactorKey,
  type GoDayInput,
  type GoDayScore,
} from "@ski/core";
import { FACTOR_NAMES, GoDayBadge, GoDayBreakdown } from "@/components/go-day";

const T = GO_DAY_DEFAULTS.tuning;
const W = GO_DAY_DEFAULTS.weights;

const muted = "text-black/60 dark:text-white/60";
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Plain-words rule for each factor, built from the tuning constants. */
export function factorRules(): { key: GoDayFactorKey; rule: string }[] {
  const [idealLo, idealHi] = T.idealHiF;
  return [
    {
      key: "freshSnow",
      rule: `Full marks for ${T.powderDayIn} in or more in the last 24 hours, or ${T.goodWeekIn} in or more over the last 7 days. The two are blended ${pct(T.freshSnow24hShare)} / ${pct(1 - T.freshSnow24hShare)}, but a big overnight dump earns full marks on its own.`,
    },
    {
      key: "terrain",
      rule: `Full marks once ${pct(T.fullTerrainShare)} of the mountain is open, since the last few trails rarely change a day. Trails count for ${pct(T.trailsShare)} and lifts for ${pct(1 - T.trailsShare)}.`,
    },
    {
      key: "temperature",
      rule: `Uses the forecast high at the base. ${idealLo}–${idealHi}°F is ideal. Colder or warmer slides down to zero at ${T.coldHiF}°F or ${T.warmHiF}°F (soft, slushy snow). A low below ${T.bitterLoF}°F takes off another 20%.`,
    },
    {
      key: "wind",
      rule: `Uses the forecast top wind speed at the summit where we have one. ${T.calmWindMph} mph or less is full marks, falling to zero at ${T.maxWindMph} mph.`,
    },
    {
      key: "snowFalling",
      rule: `Snow forecast to fall during the day, which keeps the surface fresh. ${T.snowingDayIn} in or more is full marks.`,
    },
    {
      key: "surface",
      rule: `The resort's own surface report (powder best, ice worst). Today only, because nobody reports tomorrow's surface.`,
    },
  ];
}

/** A typical good Northeast day, used as the worked example. */
export const EXAMPLE_INPUT: GoDayInput = {
  kind: "today",
  newSnow24hIn: 3,
  newSnow7dIn: 9,
  trailsOpen: 62,
  trailsTotal: 90,
  liftsOpen: 8,
  liftsTotal: 10,
  forecastHiF: 24,
  forecastLoF: 9,
  windMaxMph: 22,
  forecastSnowIn: 1,
  surface: "Packed Powder",
};

export function GoDayExplainer() {
  const example = goDayScore(EXAMPLE_INPUT)!;
  const weights = Object.values(W).reduce((a, b) => a + b, 0);
  const rules = factorRules();
  return (
    <article className="max-w-3xl space-y-8">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">How the go-day score works</h1>
        <p>
          The go-day score is one number from 0 to 100 that answers &ldquo;is it
          worth going?&rdquo; for one mountain on one day. It mixes six things
          we track, each rated from 0 (bad) to 100 (great), and then knocks the
          total down for rain or wind holds.
        </p>
      </header>

      <section className="space-y-3" aria-labelledby="factors">
        <h2 id="factors" className="text-xl font-semibold">
          What goes into it
        </h2>
        <p className={`text-sm ${muted}`}>
          The weight is how much each factor counts when every one has data.
        </p>
        <ul className="space-y-3">
          {rules.map(({ key, rule }) => (
            <li key={key} className="space-y-0.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-medium">{FACTOR_NAMES[key]}</span>
                <span className={`text-sm tabular-nums ${muted}`}>
                  {Math.round((W[key] / weights) * 100)}%
                </span>
              </div>
              <div
                aria-hidden
                className="h-1.5 rounded-full bg-sky-600 dark:bg-sky-400"
                style={{ width: `${(W[key] / weights) * 100}%` }}
              />
              <p className="text-sm">{rule}</p>
            </li>
          ))}
        </ul>
        <p className="text-sm">
          New snow and terrain count most: in the Northeast fresh snow is the
          main reason to pick one day over another, and a powder day with two
          trails open isn&apos;t much of a day.
        </p>
      </section>

      <section className="space-y-2" aria-labelledby="penalties">
        <h2 id="penalties" className="text-xl font-semibold">
          What knocks it down
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>
            Rain in the forecast: the score is multiplied by {T.rainMultiplier}.
          </li>
          <li>
            Freezing rain: multiplied by {T.freezingRainMultiplier} instead.
          </li>
          <li>
            Wind of {T.windHoldMph} mph or more, when lifts are likely on wind
            hold: multiplied by {T.windHoldMultiplier}. This stacks with rain.
          </li>
          <li>
            If the resort reports no lifts or no trails open, the day is{" "}
            <strong>Closed</strong> and scores 0.
          </li>
        </ul>
      </section>

      <section className="space-y-2" aria-labelledby="missing">
        <h2 id="missing" className="text-xl font-semibold">
          Missing data and future days
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>
            The score is a weighted average of the factors that have data. If a
            resort doesn&apos;t report the weather or its surface, that factor
            is left out rather than counted as bad, and the others count for
            more.
          </li>
          <li>
            Snow is the exception: an unreported snow figure counts as no new
            snow, so a resort that doesn&apos;t report snowfall can never beat
            one that honestly reports 0 in.
          </li>
          <li>
            Many resorts show every lift closed outside operating hours. If
            trails are open but no lifts are, we assume it&apos;s after hours
            and go by the trails.
          </li>
          <li>
            Days after today use the weather forecast, forecast snow for the
            &ldquo;new snow&rdquo;, and today&apos;s terrain. They have a{" "}
            <span className="rounded-full px-1 outline-1 outline-offset-1 outline-black/40 outline-dashed dark:outline-white/50">
              dashed outline
            </span>{" "}
            because they&apos;re less certain. A day where under{" "}
            {pct(T.minWeightShare)} of the weight had data gets one too.
          </li>
        </ul>
      </section>

      <section className="space-y-2" aria-labelledby="bands">
        <h2 id="bands" className="text-xl font-semibold">
          What the labels mean
        </h2>
        <ul className="flex flex-wrap gap-3 text-sm">
          {GO_DAY_BANDS.map((b, i) => {
            const max = i === 0 ? 100 : GO_DAY_BANDS[i - 1].min - 1;
            const s: GoDayScore = {
              score: max,
              label: b.label,
              confidence: "high",
              reasons: [],
              factors: [],
              penalties: [],
            };
            return (
              <li key={b.label} className="flex items-center gap-1.5">
                <GoDayBadge s={s} size="sm" />
                <span className={`tabular-nums ${muted}`}>
                  {b.min}–{max}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-2" aria-labelledby="example">
        <h2 id="example" className="text-xl font-semibold">
          A worked example
        </h2>
        <p className="text-sm">
          3 in overnight and 9 in this week, 62 of 90 trails and 8 of 10 lifts
          open, a high of 24°F, wind up to 22 mph, an inch more snow during the
          day and a Packed Powder report. Each factor&apos;s points are its
          rating times its weight, and the points add up to the score.
        </p>
        <GoDayBreakdown s={example} />
      </section>
    </article>
  );
}
