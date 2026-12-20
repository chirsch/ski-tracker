export type Metric = "days" | "mountains" | "days_at";

export const METRICS: {
  value: Metric;
  label: string;
  unit: [string, string];
}[] = [
  { value: "days", label: "Most days out", unit: ["day", "days"] },
  {
    value: "mountains",
    label: "Most mountains skied",
    unit: ["mountain", "mountains"],
  },
  {
    value: "days_at",
    label: "Most days at one mountain",
    unit: ["day", "days"],
  },
];

export const TITLE_MAX = 80;
/** The database allows at most a year between start and end. */
export const MAX_SPAN_DAYS = 366;

export interface ChallengeRow {
  id: number;
  created_by: string;
  title: string;
  metric: Metric;
  mountain_id: number | null;
  starts_on: string;
  ends_on: string;
}

export interface PlayerRow {
  challenge_id: number;
  user_id: string;
  status: "invited" | "accepted" | "declined";
}

export interface ChallengeInput {
  title: string;
  metric: Metric;
  mountainId: number | null;
  startsOn: string;
  endsOn: string;
  invite: string[];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validDate(s: string): boolean {
  if (!DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );
}

export function metricLabel(metric: Metric): string {
  return METRICS.find((m) => m.value === metric)?.label ?? metric;
}

export function scoreLabel(metric: Metric, score: number): string {
  const unit = METRICS.find((m) => m.value === metric)?.unit ?? [
    "point",
    "points",
  ];
  return `${score} ${score === 1 ? unit[0] : unit[1]}`;
}

/** Validates the new-challenge form. `today` is the home time zone's date. */
export function parseChallengeForm(
  form: FormData,
  today: string,
): { ok: true; value: ChallengeInput } | { ok: false; message: string } {
  const title = String(form.get("title") ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (!title) return { ok: false, message: "Give the challenge a name." };
  if (title.length > TITLE_MAX)
    return {
      ok: false,
      message: `Keep the name under ${TITLE_MAX} characters.`,
    };

  const metric = String(form.get("metric") ?? "") as Metric;
  if (!METRICS.some((m) => m.value === metric))
    return { ok: false, message: "Pick what to count." };

  let mountainId: number | null = null;
  if (metric === "days_at") {
    const n = Number(form.get("mountain_id"));
    if (!Number.isSafeInteger(n) || n <= 0)
      return { ok: false, message: "Pick the mountain." };
    mountainId = n;
  }

  const startsOn = String(form.get("starts_on") ?? "");
  const endsOn = String(form.get("ends_on") ?? "");
  if (!validDate(startsOn) || !validDate(endsOn))
    return { ok: false, message: "Pick a start and end date." };
  if (endsOn < startsOn)
    return { ok: false, message: "The end date is before the start." };
  if (daysBetween(startsOn, endsOn) > MAX_SPAN_DAYS)
    return { ok: false, message: "Keep it to a year or less." };
  if (endsOn < today)
    return { ok: false, message: "That challenge would already be over." };

  const invite = [
    ...new Set(
      form
        .getAll("invite")
        .map((v) => String(v).toLowerCase())
        .filter((v) => UUID.test(v)),
    ),
  ];
  return {
    ok: true,
    value: { title, metric, mountainId, startsOn, endsOn, invite },
  };
}

export type Phase = "upcoming" | "active" | "finished";

export function phaseOf(
  c: Pick<ChallengeRow, "starts_on" | "ends_on">,
  today: string,
): Phase {
  if (today < c.starts_on) return "upcoming";
  if (today > c.ends_on) return "finished";
  return "active";
}

/** A one-line summary of where a challenge stands in time. */
export function phaseLabel(
  c: Pick<ChallengeRow, "starts_on" | "ends_on">,
  today: string,
): string {
  const phase = phaseOf(c, today);
  if (phase === "upcoming") {
    const n = daysBetween(today, c.starts_on);
    return n === 1 ? "Starts tomorrow" : `Starts in ${n} days`;
  }
  if (phase === "finished") return "Finished";
  const n = daysBetween(today, c.ends_on);
  return n === 0 ? "Last day" : n === 1 ? "1 day left" : `${n} days left`;
}

export interface Standing {
  userId: string;
  name: string;
  isMe: boolean;
  score: number;
  lastDay: string | null;
  /** 1-based; tied scores share a rank. */
  rank: number;
}

/**
 * Orders the standings: highest score first, then who got there first
 * (earlier last day), then name. Tied scores share a rank.
 */
export function rankStandings(
  rows: { user_id: string; score: number; last_day: string | null }[],
  names: { user_id: string; display_name: string }[],
  me: string,
): Standing[] {
  const nameOf = new Map(names.map((n) => [n.user_id, n.display_name.trim()]));
  const list = rows.map((r) => ({
    userId: r.user_id,
    name: r.user_id === me ? "You" : nameOf.get(r.user_id) || "Unnamed member",
    isMe: r.user_id === me,
    score: r.score,
    lastDay: r.score > 0 ? r.last_day : null,
    rank: 0,
  }));
  list.sort(
    (a, b) =>
      b.score - a.score ||
      (a.lastDay ?? "").localeCompare(b.lastDay ?? "") ||
      a.name.localeCompare(b.name) ||
      a.userId.localeCompare(b.userId),
  );
  list.forEach((s, i) => {
    s.rank = i > 0 && list[i - 1].score === s.score ? list[i - 1].rank : i + 1;
  });
  return list;
}

/** Default dates for a new challenge: today through the end of the season (Apr 30). */
export function defaultDates(today: string): {
  startsOn: string;
  endsOn: string;
} {
  const y = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const endYear = month >= 7 ? y + 1 : y;
  let endsOn = `${endYear}-04-30`;
  if (endsOn < today) endsOn = `${endYear + 1}-04-30`;
  return { startsOn: today, endsOn };
}
