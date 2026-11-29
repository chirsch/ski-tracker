// Trail list helpers shared by the parser and the app: de-duplication and the
// open-by-difficulty breakdown. Plain TS, no Node-only APIs.

export type TrailStatusValue = "open" | "closed" | "hold";

/** The four North American difficulty ratings, easiest first. */
export const DIFFICULTY_KEYS = [
  "easier",
  "more_difficult",
  "most_difficult",
  "expert",
] as const;
export type DifficultyKey = (typeof DIFFICULTY_KEYS)[number];

export const DIFFICULTY_LABELS: Record<DifficultyKey, string> = {
  easier: "Easier",
  more_difficult: "More Difficult",
  most_difficult: "Most Difficult",
  expert: "Expert Only",
};

/** Minimal trail shape both `TrailReport` and `ski.trail_status` rows satisfy. */
export interface TrailLike {
  name: string;
  difficulty: string | null;
  status: string | null;
  area?: string | null;
}

/** "Easier", "More Difficult", "Expert Only", "Double Black" … → a key; anything else → null. */
export function difficultyKey(
  value: string | null | undefined,
): DifficultyKey | null {
  const s = (value ?? "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim();
  if (!s) return null;
  if (s.startsWith("easi") || s === "beginner" || s === "green") {
    return "easier";
  }
  if (s.startsWith("more difficult") || s === "intermediate" || s === "blue") {
    return "more_difficult";
  }
  if (s.startsWith("most difficult") || s === "advanced" || s === "black") {
    return "most_difficult";
  }
  if (s.startsWith("expert") || s.includes("double black")) return "expert";
  return null;
}

/**
 * Cross-country (Nordic) trails, which are not alpine terrain. ORDA lists them
 * in their own area ("Cross-Country Trails", "Cross Country Trails").
 */
export function isNordicTrail(t: Pick<TrailLike, "area" | "difficulty">) {
  const re = /cross[\s-]*country|nordic/i;
  return re.test(t.area ?? "") || re.test(t.difficulty ?? "");
}

/** Trail names compared without case, curly quotes or extra spaces. */
export function trailKey(name: string): string {
  return name
    .normalize("NFKC")
    .replace(/[‘’′]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const STATUS_RANK: Record<string, number> = { open: 3, hold: 2, closed: 1 };

/** The more open of two statuses: open > hold > closed > unknown. */
export function moreOpenStatus<S extends string | null>(a: S, b: S): S {
  return (STATUS_RANK[b ?? ""] ?? 0) > (STATUS_RANK[a ?? ""] ?? 0) ? b : a;
}

/**
 * One row per trail name. Some resorts list a trail under two areas (Whiteface
 * repeats its park runs under "Terrain Parks"); the first listing is kept and
 * takes the more open status of the two. `merge` can combine other fields.
 */
export function dedupeTrails<T extends TrailLike>(
  trails: readonly T[],
  merge?: (kept: T, dup: T) => T,
): T[] {
  const byKey = new Map<string, number>();
  const out: T[] = [];
  for (const t of trails) {
    const key = trailKey(t.name);
    const at = byKey.get(key);
    if (at === undefined) {
      byKey.set(key, out.length);
      out.push(t);
      continue;
    }
    const kept = out[at]!;
    const merged = merge ? merge(kept, t) : { ...kept };
    merged.status = moreOpenStatus(kept.status, t.status);
    out[at] = merged;
  }
  return out;
}

export interface DifficultyCount {
  key: DifficultyKey;
  label: string;
  open: number;
  total: number;
}

export interface TrailBreakdown {
  /** Alpine trails by difficulty, easiest first (always all four). */
  byDifficulty: DifficultyCount[];
  /** Alpine trails with no recognised difficulty. */
  other: { open: number; total: number };
  /** Cross-country trails, counted apart from the alpine breakdown. */
  nordic: { open: number; total: number };
  /** Alpine trails (the four difficulties plus `other`). */
  open: number;
  total: number;
}

/**
 * Open-of-total counts per difficulty, after de-duplication and with
 * cross-country trails set apart. Totals come from the trail rows, so they can
 * differ from the resort's headline trail count.
 */
export function trailBreakdown(trails: readonly TrailLike[]): TrailBreakdown {
  const counts = new Map<DifficultyKey, { open: number; total: number }>(
    DIFFICULTY_KEYS.map((k) => [k, { open: 0, total: 0 }]),
  );
  const other = { open: 0, total: 0 };
  const nordic = { open: 0, total: 0 };
  for (const t of dedupeTrails(trails)) {
    const key = difficultyKey(t.difficulty);
    const bucket = isNordicTrail(t) ? nordic : key ? counts.get(key)! : other;
    bucket.total++;
    if (t.status === "open") bucket.open++;
  }
  const byDifficulty = DIFFICULTY_KEYS.map((key) => ({
    key,
    label: DIFFICULTY_LABELS[key],
    ...counts.get(key)!,
  }));
  return {
    byDifficulty,
    other,
    nordic,
    open: byDifficulty.reduce((n, d) => n + d.open, other.open),
    total: byDifficulty.reduce((n, d) => n + d.total, other.total),
  };
}
