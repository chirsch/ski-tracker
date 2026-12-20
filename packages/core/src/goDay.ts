// Go-day score: one 0–100 number per mountain per day that answers "is it
// worth going?". Pure and dependency-free so the Next.js app, the morning
// digest Edge Function and the weekend planner can all share it.

/** Everything the score can use. Any field may be missing. */
export interface GoDayInput {
  /**
   * "today" scores reported conditions plus today's forecast. "future" scores
   * a later day from its forecast plus the latest terrain open, so it is
   * always marked lower confidence and ignores the reported surface.
   */
  kind: "today" | "future";
  /** Snow in the 24 hours before the day starts, inches. */
  newSnow24hIn?: number | null;
  /** Snow in the 7 days before the day starts, inches. */
  newSnow7dIn?: number | null;
  /** Snow forecast to fall during the day, inches. */
  forecastSnowIn?: number | null;
  forecastHiF?: number | null;
  forecastLoF?: number | null;
  /** Forecast maximum wind for the day, mph (summit if known; lifts care about the top). */
  windMaxMph?: number | null;
  /** WMO weather code for the day, used to spot rain and freezing rain. */
  weatherCode?: number | null;
  liftsOpen?: number | null;
  liftsTotal?: number | null;
  trailsOpen?: number | null;
  trailsTotal?: number | null;
  /** The resort's primary surface, for example "Packed Powder". Ignored for future days. */
  surface?: string | null;
}

export type GoDayFactorKey =
  "terrain" | "freshSnow" | "snowFalling" | "temperature" | "wind" | "surface";

export interface GoDayFactor {
  key: GoDayFactorKey;
  /** How good this factor is on its own, 0 (bad) to 1 (great). */
  value: number;
  /** The factor's weight from `GO_DAY_WEIGHTS`. */
  weight: number;
  /** Plain-words explanation, for example "8 in of new snow". */
  text: string;
}

export interface GoDayPenalty {
  key: "rain" | "freezingRain" | "windHold";
  /** The score is multiplied by this. */
  multiplier: number;
  text: string;
}

export type GoDayLabel = "Epic" | "Great" | "Good" | "Fair" | "Poor" | "Closed";

export interface GoDayReason {
  text: string;
  /** Whether it pulls the score up or down. */
  tone: "good" | "bad";
}

export interface GoDayScore {
  /** 0–100, rounded. */
  score: number;
  label: GoDayLabel;
  /** Low for future days, or when under half the weight had data. */
  confidence: "high" | "low";
  /** The top two or three things behind the score, most important first. */
  reasons: GoDayReason[];
  factors: GoDayFactor[];
  penalties: GoDayPenalty[];
}

/**
 * Relative weights of each factor. They don't need to sum to 100: the score is
 * the weighted average of the factors that have data, so a missing field
 * neither helps nor hurts.
 */
export const GO_DAY_WEIGHTS: Readonly<Record<GoDayFactorKey, number>> = {
  // Fresh snow is the main reason to pick one day over another in the
  // Northeast, where most days are groomed man-made snow.
  freshSnow: 30,
  // How much of the mountain you can actually ski. Weighted as heavily as
  // snow: a powder day with two trails open isn't much of a day.
  terrain: 30,
  // Comfort and snow quality: very cold days are miserable on chairlifts,
  // warm days turn the snow to slush.
  temperature: 15,
  // Wind chill on the lifts, and the main reason lifts go on hold.
  wind: 15,
  // Snow falling during the day refreshes the surface as you ski. Smaller
  // than fresh snow because it's a forecast, not a measurement.
  snowFalling: 10,
  // The resort's own surface report. Small because it mostly restates the
  // snow and temperature factors, but it catches ice after a thaw-freeze.
  surface: 10,
};

/** Tuning constants for the factor curves, in one place. */
export const GO_DAY_TUNING = {
  /** 24h snow that earns full marks on its own, inches. */
  powderDayIn: 8,
  /** 7-day snow that earns full marks, inches. */
  goodWeekIn: 18,
  /** Share of the fresh-snow factor that comes from the last 24h (the rest from 7 days). */
  freshSnow24hShare: 0.7,
  /** Snowfall during the day that earns full marks, inches. */
  snowingDayIn: 6,
  /** Share of trails open that already counts as the whole mountain. */
  fullTerrainShare: 0.75,
  /** Share of the terrain factor that comes from trails (the rest from lifts). */
  trailsShare: 0.7,
  /** Daily highs in this range are ideal, °F. */
  idealHiF: [20, 36] as const,
  /** A high at or below this, or at or above the warm limit, scores zero, °F. */
  coldHiF: 0,
  warmHiF: 50,
  /** Lows below this start to cost a little more (frostbite on the lift), °F. */
  bitterLoF: -10,
  /** Wind at or below this is calm, at or above the max scores zero, mph. */
  calmWindMph: 15,
  maxWindMph: 45,
  /** Above this, lifts (especially upper chairs) are likely on wind hold. */
  windHoldMph: 40,
  /** Penalty multipliers. */
  rainMultiplier: 0.55,
  freezingRainMultiplier: 0.4,
  windHoldMultiplier: 0.7,
  /** Under this share of the total weight with data, confidence is low. */
  minWeightShare: 0.5,
} as const;

/** Score bands, highest first. */
export const GO_DAY_BANDS: readonly { min: number; label: GoDayLabel }[] = [
  { min: 85, label: "Epic" },
  { min: 70, label: "Great" },
  { min: 50, label: "Good" },
  { min: 30, label: "Fair" },
  { min: 0, label: "Poor" },
];

export type GoDayWeights = Record<GoDayFactorKey, number>;

/** The tuning constants, widened so a simulator can change them. */
export type GoDayTuning = {
  -readonly [K in keyof typeof GO_DAY_TUNING]: K extends "idealHiF"
    ? readonly [number, number]
    : number;
};

/**
 * Everything adjustable about the score. The app uses `GO_DAY_DEFAULTS`; the
 * admin simulator passes its own to see how a change would rank mountains.
 */
export interface GoDayConfig {
  weights: GoDayWeights;
  tuning: GoDayTuning;
  /**
   * How to treat a snow figure the resort doesn't report. `"zero"` counts it
   * as no new snow, so leaving it out can never beat reporting 0 in. `"skip"`
   * leaves the factor out of the average (the original behaviour).
   */
  missingSnow: "zero" | "skip";
}

export const GO_DAY_DEFAULTS: Readonly<GoDayConfig> = {
  weights: { ...GO_DAY_WEIGHTS },
  tuning: { ...GO_DAY_TUNING },
  missingSnow: "zero",
};

/**
 * Surface reports to a 0–1 quality. Matched as lower-case substrings, and
 * the longest match wins, so "Frozen Granular" isn't read as "granular".
 * Unknown surfaces are left out of the score.
 */
const SURFACES: readonly [string, number][] = [
  ["packed powder", 0.85],
  ["powder", 1],
  ["machine groomed", 0.7],
  ["groomed", 0.7],
  ["machine made", 0.65],
  ["corn", 0.6],
  ["spring", 0.55],
  ["loose granular", 0.55],
  ["wet packed", 0.45],
  ["variable", 0.45],
  ["wet granular", 0.4],
  ["wet snow", 0.4],
  ["granular", 0.35],
  ["frozen granular", 0.25],
  ["hard pack", 0.25],
  ["hardpack", 0.25],
  ["icy", 0.1],
  ["ice", 0.1],
];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const isNum = (x: number | null | undefined): x is number =>
  typeof x === "number" && Number.isFinite(x);
const inches = (x: number) => `${Math.round(x * 10) / 10} in`;
const deg = (x: number) => `${Math.round(x)}°F`;

const RAIN_CODES = new Set([51, 53, 55, 61, 63, 65, 80, 81, 82]);
const FREEZING_RAIN_CODES = new Set([56, 57, 66, 67]);

export function surfaceQuality(
  surface: string | null | undefined,
): number | null {
  if (!surface) return null;
  const s = surface.toLowerCase();
  let best: [string, number] | null = null;
  for (const entry of SURFACES) {
    if (s.includes(entry[0]) && (!best || entry[0].length > best[0].length)) {
      best = entry;
    }
  }
  return best ? best[1] : null;
}

function share(
  open: number | null | undefined,
  total: number | null | undefined,
) {
  if (!isNum(open) || !isNum(total) || total <= 0) return null;
  return clamp01(open / total);
}

/**
 * Many resorts show every lift closed outside operating hours while the trail
 * list still shows what's open for the day. Zero lifts with trails open is
 * that overnight state, not a closed mountain, so the lift count is ignored.
 */
function liftsAfterHours(i: GoDayInput): boolean {
  return i.liftsOpen === 0 && isNum(i.trailsOpen) && i.trailsOpen > 0;
}

function terrainFactor(i: GoDayInput, c: GoDayConfig): GoDayFactor | null {
  const t = c.tuning;
  const trails = share(i.trailsOpen, i.trailsTotal);
  const lifts = liftsAfterHours(i) ? null : share(i.liftsOpen, i.liftsTotal);
  if (trails == null && lifts == null) return null;
  const curve = (x: number) => clamp01(x / t.fullTerrainShare);
  const value =
    trails != null && lifts != null
      ? t.trailsShare * curve(trails) + (1 - t.trailsShare) * curve(lifts)
      : curve((trails ?? lifts)!);
  const pct = Math.round((trails ?? lifts)! * 100);
  const what = trails != null ? "trails" : "lifts";
  const text =
    value >= 0.9
      ? `Most of the mountain is open (${pct}% of ${what})`
      : value >= 0.5
        ? `${pct}% of ${what} open`
        : `Only ${pct}% of ${what} open`;
  return { key: "terrain", value, weight: c.weights.terrain, text };
}

function freshSnowFactor(i: GoDayInput, c: GoDayConfig): GoDayFactor | null {
  const t = c.tuning;
  let d24 = isNum(i.newSnow24hIn) ? Math.max(0, i.newSnow24hIn) : null;
  let d7 = isNum(i.newSnow7dIn) ? Math.max(0, i.newSnow7dIn) : null;
  if (c.missingSnow === "zero") {
    if (d24 == null && d7 == null) {
      return {
        key: "freshSnow",
        value: 0,
        weight: c.weights.freshSnow,
        text: "No new-snow report",
      };
    }
    // Unreported 24h snow counts as none. Unreported 7-day snow is at least
    // the 24h figure, which is all we know.
    d24 ??= 0;
    d7 ??= d24;
  }
  if (d24 == null && d7 == null) return null;
  const v24 = d24 != null ? clamp01(d24 / t.powderDayIn) : null;
  const v7 = d7 != null ? clamp01(d7 / t.goodWeekIn) : null;
  // A big 24h dump is a powder day even if the week was otherwise dry, so
  // the 24h part alone can reach full marks.
  const value =
    v24 != null && v7 != null
      ? Math.max(
          v24,
          t.freshSnow24hShare * v24 + (1 - t.freshSnow24hShare) * v7,
        )
      : (v24 ?? v7)!;
  let text: string;
  if (d24 != null && d24 >= 1) text = `${inches(d24)} of new snow`;
  else if (d7 != null && d7 >= 1)
    text = `${value < 0.5 ? "Only " : ""}${inches(d7)} of snow this week`;
  else text = d7 != null ? "No new snow this week" : "No new snow";
  return { key: "freshSnow", value, weight: c.weights.freshSnow, text };
}

function snowFallingFactor(i: GoDayInput, c: GoDayConfig): GoDayFactor | null {
  if (!isNum(i.forecastSnowIn)) return null;
  const s = Math.max(0, i.forecastSnowIn);
  const value = clamp01(s / c.tuning.snowingDayIn);
  const text =
    s >= 0.5
      ? `${inches(s)} of snow forecast during the day`
      : "No snow forecast";
  return {
    key: "snowFalling",
    value,
    weight: c.weights.snowFalling,
    text,
  };
}

function temperatureFactor(i: GoDayInput, c: GoDayConfig): GoDayFactor | null {
  const t = c.tuning;
  const hi = isNum(i.forecastHiF) ? i.forecastHiF : null;
  const lo = isNum(i.forecastLoF) ? i.forecastLoF : null;
  if (hi == null && lo == null) return null;
  // Without a high, guess it's about 12°F above the low.
  const h = hi ?? lo! + 12;
  const [idealLo, idealHi] = t.idealHiF;
  let value: number;
  if (h < idealLo) value = clamp01((h - t.coldHiF) / (idealLo - t.coldHiF));
  else if (h > idealHi)
    value = clamp01((t.warmHiF - h) / (t.warmHiF - idealHi));
  else value = 1;
  if (lo != null && lo < t.bitterLoF) value = clamp01(value - 0.2);
  const bitter = lo != null && lo < t.bitterLoF ? `, low of ${deg(lo)}` : "";
  const text =
    h < idealLo
      ? `${value >= 0.5 ? "Chilly" : "Cold"}, high of ${deg(h)}${bitter}`
      : h > idealHi
        ? value >= 0.5
          ? `Mild, high of ${deg(h)}`
          : `Warm, high of ${deg(h)}, snow may be soft`
        : `Comfortable, high of ${deg(h)}${bitter}`;
  return {
    key: "temperature",
    value,
    weight: c.weights.temperature,
    text,
  };
}

function windFactor(i: GoDayInput, c: GoDayConfig): GoDayFactor | null {
  if (!isNum(i.windMaxMph)) return null;
  const t = c.tuning;
  const w = i.windMaxMph;
  const value = clamp01((t.maxWindMph - w) / (t.maxWindMph - t.calmWindMph));
  const text =
    w <= t.calmWindMph
      ? `Light wind (${Math.round(w)} mph)`
      : w < t.windHoldMph
        ? `Breezy, up to ${Math.round(w)} mph`
        : `Windy, up to ${Math.round(w)} mph`;
  return { key: "wind", value, weight: c.weights.wind, text };
}

function surfaceFactor(i: GoDayInput, c: GoDayConfig): GoDayFactor | null {
  if (i.kind !== "today") return null;
  const q = surfaceQuality(i.surface);
  if (q == null) return null;
  return {
    key: "surface",
    value: q,
    weight: c.weights.surface,
    text: `Surface: ${i.surface!.trim()}`,
  };
}

function penaltiesFor(i: GoDayInput, c: GoDayConfig): GoDayPenalty[] {
  const t = c.tuning;
  const out: GoDayPenalty[] = [];
  if (isNum(i.weatherCode) && FREEZING_RAIN_CODES.has(i.weatherCode)) {
    out.push({
      key: "freezingRain",
      multiplier: t.freezingRainMultiplier,
      text: "Freezing rain in the forecast",
    });
  } else if (isNum(i.weatherCode) && RAIN_CODES.has(i.weatherCode)) {
    out.push({
      key: "rain",
      multiplier: t.rainMultiplier,
      text: "Rain in the forecast",
    });
  }
  if (isNum(i.windMaxMph) && i.windMaxMph >= t.windHoldMph) {
    out.push({
      key: "windHold",
      multiplier: t.windHoldMultiplier,
      text: "Lifts may be on wind hold",
    });
  }
  return out;
}

export function goDayLabel(score: number): GoDayLabel {
  return GO_DAY_BANDS.find((b) => score >= b.min)!.label;
}

/**
 * Scores one day at one mountain. Returns null when there's nothing to score
 * (no terrain, snow or weather data at all).
 *
 * Score = weighted average of the factors with data (0–100), times any
 * penalties (rain, wind hold). If the resort reports nothing open, the day
 * scores 0 and is labelled "Closed".
 */
export function goDayScore(
  input: GoDayInput,
  config: GoDayConfig = GO_DAY_DEFAULTS,
): GoDayScore | null {
  const c = config;
  const others = [
    terrainFactor(input, c),
    snowFallingFactor(input, c),
    temperatureFactor(input, c),
    windFactor(input, c),
    surfaceFactor(input, c),
  ].filter((f): f is GoDayFactor => f != null);
  // A missing snow report only counts against a day that has other data.
  const snow =
    others.length > 0 || isNum(input.newSnow24hIn) || isNum(input.newSnow7dIn)
      ? freshSnowFactor(input, c)
      : null;
  // Order breaks ties between reasons: snow is the more useful thing to say.
  // Factors with no weight can't move the score, so they're left out.
  const factors = (snow ? [snow, ...others] : others).filter(
    (f) => f.weight > 0,
  );
  if (factors.length === 0) return null;

  const totalWeight = Object.values(c.weights).reduce((a, b) => a + b, 0);
  const usedWeight = factors.reduce((a, f) => a + f.weight, 0);
  const lowData = usedWeight / totalWeight < c.tuning.minWeightShare;
  const confidence = input.kind === "future" || lowData ? "low" : "high";

  const closed =
    (isNum(input.liftsOpen) &&
      isNum(input.liftsTotal) &&
      input.liftsTotal > 0 &&
      input.liftsOpen === 0 &&
      !liftsAfterHours(input)) ||
    (isNum(input.trailsOpen) &&
      isNum(input.trailsTotal) &&
      input.trailsTotal > 0 &&
      input.trailsOpen === 0);
  if (closed) {
    return {
      score: 0,
      label: "Closed",
      confidence,
      reasons: [{ text: "Nothing is open", tone: "bad" }],
      factors,
      penalties: [],
    };
  }

  const penalties = penaltiesFor(input, c);
  const average =
    factors.reduce((a, f) => a + f.weight * f.value, 0) / usedWeight;
  const multiplier = penalties.reduce((a, p) => a * p.multiplier, 1);
  const score = Math.round(clamp01(average * multiplier) * 100);

  return {
    score,
    label: goDayLabel(score),
    confidence,
    reasons: topReasons(factors, penalties),
    factors,
    penalties,
  };
}

/**
 * Penalties first (they move the score most), then the factors furthest from
 * neutral, weighted. At most three.
 */
function topReasons(
  factors: readonly GoDayFactor[],
  penalties: readonly GoDayPenalty[],
): GoDayReason[] {
  const out: GoDayReason[] = penalties.map((p) => ({
    text: p.text,
    tone: "bad",
  }));
  const ranked = [...factors]
    .map((f) => ({ f, pull: f.weight * (f.value - 0.5) }))
    // Skip near-neutral factors: they don't explain anything.
    .filter(({ pull }) => Math.abs(pull) >= 2)
    // Wind already explained by a wind-hold penalty.
    .filter(
      ({ f }) =>
        !(f.key === "wind" && penalties.some((p) => p.key === "windHold")),
    )
    .sort((a, b) => Math.abs(b.pull) - Math.abs(a.pull));
  for (const { f, pull } of ranked) {
    if (out.length >= 3) break;
    out.push({ text: f.text, tone: pull >= 0 ? "good" : "bad" });
  }
  return out.slice(0, 3);
}

/** Reported conditions, as of now. */
export interface GoDayCurrent {
  newSnow24hIn?: number | null;
  newSnow7dIn?: number | null;
  liftsOpen?: number | null;
  liftsTotal?: number | null;
  trailsOpen?: number | null;
  trailsTotal?: number | null;
  surface?: string | null;
}

/** One forecast day. */
export interface GoDayForecastDay {
  /** Local calendar date, `YYYY-MM-DD`. */
  date: string;
  snowfallIn?: number | null;
  hiF?: number | null;
  loF?: number | null;
  windMaxMph?: number | null;
  weatherCode?: number | null;
}

export interface GoDayDay {
  date: string;
  score: GoDayScore | null;
}

/**
 * Scores each forecast day from `today` on. Today uses the reported snow and
 * surface. A later day counts the forecast snow of the day before as its
 * "24h" snow, and adds the forecast snow since today to the reported 7-day
 * total (older snow isn't aged out, so this leans generous; these days are
 * low confidence anyway). Terrain open is the latest report for every day.
 */
export function goDayWeek(
  current: GoDayCurrent | null,
  forecast: readonly GoDayForecastDay[],
  today: string,
  config: GoDayConfig = GO_DAY_DEFAULTS,
): GoDayDay[] {
  const days: GoDayForecastDay[] = [...forecast]
    .filter((d) => d.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  // Today still gets a score from the report when its forecast is missing.
  if (current && days[0]?.date !== today) days.unshift({ date: today });
  const terrain = {
    liftsOpen: current?.liftsOpen,
    liftsTotal: current?.liftsTotal,
    trailsOpen: current?.trailsOpen,
    trailsTotal: current?.trailsTotal,
  };
  let snowSinceToday = 0;
  let prevSnow: number | null = null;
  return days.map((d) => {
    const weather = {
      forecastSnowIn: d.snowfallIn,
      forecastHiF: d.hiF,
      forecastLoF: d.loF,
      windMaxMph: d.windMaxMph,
      weatherCode: d.weatherCode,
    };
    const input: GoDayInput =
      d.date === today
        ? {
            kind: "today",
            ...terrain,
            ...weather,
            newSnow24hIn: current?.newSnow24hIn,
            newSnow7dIn: current?.newSnow7dIn,
            surface: current?.surface,
          }
        : {
            kind: "future",
            ...terrain,
            ...weather,
            newSnow24hIn: prevSnow,
            newSnow7dIn: isNum(current?.newSnow7dIn)
              ? current.newSnow7dIn + snowSinceToday
              : prevSnow != null
                ? snowSinceToday
                : null,
          };
    const snow = isNum(d.snowfallIn) ? Math.max(0, d.snowfallIn) : null;
    prevSnow = snow;
    snowSinceToday += snow ?? 0;
    return { date: d.date, score: goDayScore(input, config) };
  });
}
