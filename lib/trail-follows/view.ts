import { trailKey } from "@ski/core";

/** Longest trail name the database accepts (ski.trail_follows check). */
export const MAX_TRAIL_NAME = 200;

/** The follow form's trail name, trimmed; null if empty or too long. */
export function parseTrailName(
  value: FormDataEntryValue | null,
): string | null {
  if (typeof value !== "string") return null;
  const name = value.replace(/\s+/g, " ").trim();
  return name.length >= 1 && name.length <= MAX_TRAIL_NAME ? name : null;
}

/** A trail the user follows, as shown on the mountain page. */
export interface FollowedTrail {
  key: string;
  name: string;
  /** Current status, or null when today's report doesn't list the trail. */
  status: string | null;
}

/**
 * The user's followed trails on this mountain, matched to the current report
 * by trail key (so a renamed-only-in-case trail still matches), in the order
 * the user followed them.
 */
export function followedTrails(
  follows: readonly { trail_key: string; trail_name: string }[],
  trails: readonly { name: string; status: string | null }[],
): FollowedTrail[] {
  const byKey = new Map(trails.map((t) => [trailKey(t.name), t]));
  return follows.map((f) => {
    const t = byKey.get(f.trail_key);
    return {
      key: f.trail_key,
      name: t?.name ?? f.trail_name,
      status: t?.status ?? null,
    };
  });
}
