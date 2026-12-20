// Small number readers shared by the adapters for hand-typed report values
// such as `12 - 36 "`, `1 - 2 in.`, `7"`, `8 / 82` or `22 Trails`.

/** Every number in the text, in order: `4 " - 6 "` → [4, 6]. */
export function numbersIn(value: string | null | undefined): number[] {
  return [...String(value ?? "").matchAll(/\d+(?:\.\d+)?/g)].map((m) =>
    Number(m[0]),
  );
}

/** A range as [low, high]; one number gives [n, n]; none gives [null, null]. */
export function range(
  value: string | null | undefined,
): [number | null, number | null] {
  const n = numbersIn(value);
  if (n.length === 0) return [null, null];
  return [Math.min(...n), Math.max(...n)];
}

/**
 * A snowfall amount. A range such as `4 " - 6 "` reads as its upper end, the
 * way resorts headline it ("up to 6 inches").
 */
export function upper(value: string | null | undefined): number | null {
  return range(value)[1];
}

/** `8 / 82` → [8, 82]; `22 Trails` → [22, null]; nothing → [null, null]. */
export function ratio(
  value: string | null | undefined,
): [number | null, number | null] {
  const n = numbersIn(value);
  return [n[0] ?? null, n[1] ?? null];
}

/** A finite number from a number or numeric string, else null. */
export function num(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).trim());
  return Number.isFinite(n) ? n : null;
}

/**
 * A lift-line wait in whole minutes: `5`, `"5"`, `"5 min"` → 5. Null for
 * missing, negative or absurd values (over 3 hours is a bad feed, not a line).
 */
export function waitMinutes(value: unknown): number | null {
  const n =
    typeof value === "string" ? (numbersIn(value)[0] ?? null) : num(value);
  if (n === null || n < 0 || n > 180) return null;
  return Math.round(n);
}

/** ISO UTC string from anything `Date` reads; null when it doesn't. */
export function isoOrNull(value: string | null | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function countOpen(rows: readonly { status: string | null }[]): number {
  return rows.filter((r) => r.status === "open").length;
}

/** "SURFACE_LIFT" or "tree-skiing" → "Surface Lift" / "Tree Skiing". */
export function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(" ");
}
