"use client";

import {
  GO_DAY_DEFAULTS,
  goDayWeek,
  type GoDayConfig,
  type GoDayFactorKey,
  type GoDayScore,
  type GoDayTuning,
} from "@ski/core";
import { useEffect, useMemo, useState } from "react";
import { buttonClass, mutedClass } from "@/components/admin/ui";
import { FACTOR_NAMES, GoDayBadge, GoDayBreakdown } from "@/components/go-day";
import type { SimMountain } from "@/lib/admin/go-score";
import { dayLabel } from "@/lib/dashboard/format";

const STORAGE_KEY = "ski.goScoreSimulator";

type NumberKey = Exclude<keyof GoDayTuning, "idealHiF">;

interface Knob<K> {
  key: K;
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
}

const WEIGHT_KNOBS: Knob<GoDayFactorKey>[] = (
  [
    "freshSnow",
    "terrain",
    "temperature",
    "wind",
    "snowFalling",
    "surface",
  ] as const
).map((key) => ({ key, label: FACTOR_NAMES[key], min: 0, max: 60, step: 1 }));

const TUNING_GROUPS: { title: string; knobs: Knob<NumberKey>[] }[] = [
  {
    title: "Snow",
    knobs: [
      {
        key: "powderDayIn",
        label: "24h snow for full marks",
        min: 1,
        max: 24,
        step: 1,
        unit: "in",
      },
      {
        key: "goodWeekIn",
        label: "7-day snow for full marks",
        min: 1,
        max: 48,
        step: 1,
        unit: "in",
      },
      {
        key: "freshSnow24hShare",
        label: "Share from the last 24h",
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: "snowingDayIn",
        label: "Snow during the day for full marks",
        min: 1,
        max: 18,
        step: 1,
        unit: "in",
      },
    ],
  },
  {
    title: "Terrain",
    knobs: [
      {
        key: "fullTerrainShare",
        label: "Share open for full marks",
        min: 0.1,
        max: 1,
        step: 0.05,
      },
      {
        key: "trailsShare",
        label: "Trails' share (rest is lifts)",
        min: 0,
        max: 1,
        step: 0.05,
      },
    ],
  },
  {
    title: "Temperature",
    knobs: [
      {
        key: "coldHiF",
        label: "High that scores zero (cold)",
        min: -30,
        max: 30,
        step: 1,
        unit: "°F",
      },
      {
        key: "warmHiF",
        label: "High that scores zero (warm)",
        min: 30,
        max: 70,
        step: 1,
        unit: "°F",
      },
      {
        key: "bitterLoF",
        label: "Bitter low (−20%)",
        min: -40,
        max: 20,
        step: 1,
        unit: "°F",
      },
    ],
  },
  {
    title: "Wind",
    knobs: [
      {
        key: "calmWindMph",
        label: "Calm (full marks) up to",
        min: 0,
        max: 40,
        step: 1,
        unit: "mph",
      },
      {
        key: "maxWindMph",
        label: "Wind that scores zero",
        min: 10,
        max: 80,
        step: 1,
        unit: "mph",
      },
      {
        key: "windHoldMph",
        label: "Wind-hold penalty from",
        min: 10,
        max: 80,
        step: 1,
        unit: "mph",
      },
    ],
  },
  {
    title: "Penalties and confidence",
    knobs: [
      { key: "rainMultiplier", label: "Rain ×", min: 0, max: 1, step: 0.05 },
      {
        key: "freezingRainMultiplier",
        label: "Freezing rain ×",
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: "windHoldMultiplier",
        label: "Wind hold ×",
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: "minWeightShare",
        label: "Low confidence below this share of weight",
        min: 0,
        max: 1,
        step: 0.05,
      },
    ],
  },
];

function cloneDefaults(): GoDayConfig {
  return {
    weights: { ...GO_DAY_DEFAULTS.weights },
    tuning: { ...GO_DAY_DEFAULTS.tuning },
    missingSnow: GO_DAY_DEFAULTS.missingSnow,
  };
}

/** Only the settings that differ from the live ones, for copying. */
export function configChanges(c: GoDayConfig): Record<string, unknown> {
  const d = GO_DAY_DEFAULTS;
  const out: Record<string, unknown> = {};
  const weights = Object.fromEntries(
    Object.entries(c.weights).filter(
      ([k, v]) => d.weights[k as GoDayFactorKey] !== v,
    ),
  );
  if (Object.keys(weights).length) out.weights = weights;
  const tuning = Object.fromEntries(
    Object.entries(c.tuning).filter(
      ([k, v]) =>
        JSON.stringify(d.tuning[k as keyof GoDayTuning]) !== JSON.stringify(v),
    ),
  );
  if (Object.keys(tuning).length) out.tuning = tuning;
  if (c.missingSnow !== d.missingSnow) out.missingSnow = c.missingSnow;
  return out;
}

/** Reads saved settings, keeping only keys the score still knows. */
function loadSaved(): GoDayConfig | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<GoDayConfig>;
    const c = cloneDefaults();
    for (const k of Object.keys(c.weights) as GoDayFactorKey[]) {
      const v = saved.weights?.[k];
      if (typeof v === "number") c.weights[k] = v;
    }
    for (const k of Object.keys(c.tuning) as (keyof GoDayTuning)[]) {
      const v = saved.tuning?.[k];
      if (k === "idealHiF") {
        if (Array.isArray(v) && v.length === 2)
          c.tuning.idealHiF = [v[0], v[1]];
      } else if (typeof v === "number") c.tuning[k] = v;
    }
    if (saved.missingSnow === "skip" || saved.missingSnow === "zero")
      c.missingSnow = saved.missingSnow;
    return c;
  } catch {
    return null;
  }
}

interface Row {
  m: SimMountain;
  sim: GoDayScore | null;
  live: GoDayScore | null;
  simRank: number | null;
  liveRank: number | null;
}

function ranks(scores: (GoDayScore | null)[]): (number | null)[] {
  const order = scores
    .map((s, i) => ({ s, i }))
    .filter((x) => x.s)
    .sort((a, b) => b.s!.score - a.s!.score);
  const out: (number | null)[] = scores.map(() => null);
  order.forEach((x, n) => {
    // Ties share a rank.
    const prev = order[n - 1];
    out[x.i] = prev && prev.s!.score === x.s!.score ? out[prev.i] : n + 1;
  });
  return out;
}

function Slider<K extends string>({
  knob,
  value,
  live,
  onChange,
}: {
  knob: Knob<K>;
  value: number;
  live: number;
  onChange: (v: number) => void;
}) {
  const id = `sim-${knob.key}`;
  const changed = value !== live;
  return (
    <div className="space-y-0.5">
      <label htmlFor={id} className="flex justify-between gap-2 text-sm">
        <span>{knob.label}</span>
        <span className="tabular-nums">
          <span className={changed ? "font-semibold" : ""}>{value}</span>
          {knob.unit ? ` ${knob.unit}` : ""}
          {changed && <span className={mutedClass}> (live {live})</span>}
        </span>
      </label>
      <input
        id={id}
        type="range"
        min={knob.min}
        max={knob.max}
        step={knob.step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full"
      />
    </div>
  );
}

export function GoScoreSimulator({
  mountains,
}: {
  mountains: readonly SimMountain[];
}) {
  const [config, setConfig] = useState<GoDayConfig>(cloneDefaults);
  const [loaded, setLoaded] = useState(false);
  const [dayIndex, setDayIndex] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const saved = loadSaved();
    // Restoring saved settings has to wait until the browser can read them.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved) setConfig(saved);
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded)
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  }, [config, loaded]);

  const weeks = useMemo(
    () =>
      mountains.map((m) => ({
        m,
        sim: goDayWeek(m.current, m.forecast, m.today, config),
        live: goDayWeek(m.current, m.forecast, m.today, GO_DAY_DEFAULTS),
      })),
    [mountains, config],
  );
  const dates = useMemo(() => {
    const all = new Set<string>();
    for (const w of weeks) for (const d of w.live) all.add(d.date);
    return [...all].sort();
  }, [weeks]);
  const date = dates[Math.min(dayIndex, dates.length - 1)];
  const today = mountains[0]?.today ?? date;

  const rows: Row[] = useMemo(() => {
    const base = weeks.map((w) => ({
      m: w.m,
      sim: w.sim.find((d) => d.date === date)?.score ?? null,
      live: w.live.find((d) => d.date === date)?.score ?? null,
    }));
    const simRanks = ranks(base.map((r) => r.sim));
    const liveRanks = ranks(base.map((r) => r.live));
    return base
      .map((r, i) => ({ ...r, simRank: simRanks[i], liveRank: liveRanks[i] }))
      .sort(
        (a, b) =>
          (b.sim?.score ?? -1) - (a.sim?.score ?? -1) ||
          a.m.name.localeCompare(b.m.name),
      );
  }, [weeks, date]);

  const changes = configChanges(config);
  const changed = Object.keys(changes).length > 0;
  const totalWeight = Object.values(config.weights).reduce((a, b) => a + b, 0);
  const setWeight = (k: GoDayFactorKey, v: number) =>
    setConfig((c) => ({ ...c, weights: { ...c.weights, [k]: v } }));
  const setTuning = (k: NumberKey, v: number) =>
    setConfig((c) => ({ ...c, tuning: { ...c.tuning, [k]: v } }));
  const setIdeal = (i: 0 | 1, v: number) =>
    setConfig((c) => {
      const next: [number, number] = [...c.tuning.idealHiF];
      next[i] = v;
      return { ...c, tuning: { ...c.tuning, idealHiF: next } };
    });

  async function copy() {
    await navigator.clipboard.writeText(JSON.stringify(changes, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[20rem_1fr]">
      <aside className="space-y-6" aria-label="Score settings">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={buttonClass}
            disabled={!changed}
            onClick={() => setConfig(cloneDefaults())}
          >
            Reset to live
          </button>
          <button
            type="button"
            className={buttonClass}
            disabled={!changed}
            onClick={copy}
          >
            {copied ? "Copied" : "Copy changes"}
          </button>
        </div>

        <fieldset className="space-y-3">
          <legend className="font-semibold">Weights</legend>
          {WEIGHT_KNOBS.map((k) => (
            <div key={k.key}>
              <Slider
                knob={k}
                value={config.weights[k.key]}
                live={GO_DAY_DEFAULTS.weights[k.key]}
                onChange={(v) => setWeight(k.key, v)}
              />
              <div className={`text-xs tabular-nums ${mutedClass}`}>
                {totalWeight > 0
                  ? Math.round((config.weights[k.key] / totalWeight) * 100)
                  : 0}
                % of the score when all data is there
              </div>
            </div>
          ))}
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="font-semibold">Missing snow report</legend>
          {(
            [
              ["zero", "Counts as 0 in (live)"],
              ["skip", "Left out of the average (old)"],
            ] as const
          ).map(([v, label]) => (
            <label key={v} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="missingSnow"
                checked={config.missingSnow === v}
                onChange={() => setConfig((c) => ({ ...c, missingSnow: v }))}
              />
              {label}
            </label>
          ))}
        </fieldset>

        {TUNING_GROUPS.map((g) => (
          <fieldset key={g.title} className="space-y-3">
            <legend className="font-semibold">{g.title}</legend>
            {g.title === "Temperature" &&
              ([0, 1] as const).map((i) => (
                <Slider
                  key={i}
                  knob={{
                    key: `ideal${i}`,
                    label: i === 0 ? "Ideal high from" : "Ideal high to",
                    min: -10,
                    max: 50,
                    step: 1,
                    unit: "°F",
                  }}
                  value={config.tuning.idealHiF[i]}
                  live={GO_DAY_DEFAULTS.tuning.idealHiF[i]}
                  onChange={(v) => setIdeal(i, v)}
                />
              ))}
            {g.knobs.map((k) => (
              <Slider
                key={k.key}
                knob={k}
                value={config.tuning[k.key]}
                live={GO_DAY_DEFAULTS.tuning[k.key]}
                onChange={(v) => setTuning(k.key, v)}
              />
            ))}
          </fieldset>
        ))}

        {changed && (
          <pre className="overflow-x-auto rounded-md bg-black/5 p-2 text-xs dark:bg-white/10">
            {JSON.stringify(changes, null, 2)}
          </pre>
        )}
      </aside>

      <section className="space-y-3" aria-labelledby="sim-results">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="sim-results" className="text-xl font-semibold">
            Mountains, best first
          </h2>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Day">
            {dates.map((d, i) => (
              <button
                key={d}
                type="button"
                aria-pressed={d === date}
                onClick={() => setDayIndex(i)}
                className={`${buttonClass} ${d === date ? "bg-black/10 dark:bg-white/15" : ""}`}
              >
                {dayLabel(d, today)}
              </button>
            ))}
          </div>
        </div>
        <p className={`text-sm ${mutedClass}`}>
          Scores with your settings next to the live score. Nothing is saved to
          the app: copy your changes and ask for them to be made live.
        </p>
        <table className="w-full text-sm">
          <thead className={`text-left text-xs ${mutedClass}`}>
            <tr>
              <th className="py-1 pr-2 font-normal">#</th>
              <th className="py-1 pr-2 font-normal">Mountain</th>
              <th className="py-1 pr-2 font-normal">Simulated</th>
              <th className="py-1 pr-2 font-normal">Live</th>
              <th className="py-1 text-right font-normal">Change</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.map((r) => {
              const diff = r.sim && r.live ? r.sim.score - r.live.score : null;
              const moved =
                r.simRank != null && r.liveRank != null
                  ? r.liveRank - r.simRank
                  : 0;
              const isOpen = open === r.m.slug;
              return (
                <SimRow
                  key={r.m.slug}
                  r={r}
                  diff={diff}
                  moved={moved}
                  isOpen={isOpen}
                  toggle={() => setOpen(isOpen ? null : r.m.slug)}
                />
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function SimRow({
  r,
  diff,
  moved,
  isOpen,
  toggle,
}: {
  r: Row;
  diff: number | null;
  moved: number;
  isOpen: boolean;
  toggle: () => void;
}) {
  return (
    <>
      <tr className="border-t border-black/10 align-top dark:border-white/10">
        <td className="py-1.5 pr-2">{r.simRank ?? "–"}</td>
        <td className="py-1.5 pr-2">
          <button
            type="button"
            onClick={toggle}
            aria-expanded={isOpen}
            className="text-left hover:underline"
          >
            {r.m.name}
          </button>
          <span className={`ml-1 text-xs ${mutedClass}`}>{r.m.state}</span>
        </td>
        <td className="py-1.5 pr-2">
          {r.sim ? <GoDayBadge s={r.sim} size="sm" /> : "–"}
        </td>
        <td className="py-1.5 pr-2">
          {r.live ? <GoDayBadge s={r.live} size="sm" /> : "–"}
        </td>
        <td className="py-1.5 text-right">
          {diff == null || diff === 0 ? (
            <span className={mutedClass}>–</span>
          ) : (
            <span
              className={
                diff > 0
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-amber-700 dark:text-amber-400"
              }
            >
              {diff > 0 ? "+" : ""}
              {diff}
            </span>
          )}
          {moved !== 0 && (
            <span className={`ml-1 text-xs ${mutedClass}`}>
              {moved > 0 ? `▲${moved}` : `▼${-moved}`}
            </span>
          )}
        </td>
      </tr>
      {isOpen && (
        <tr>
          <td />
          <td colSpan={4} className="pb-3">
            {r.sim ? (
              <GoDayBreakdown s={r.sim} />
            ) : (
              <p className={mutedClass}>Not enough data to score.</p>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
