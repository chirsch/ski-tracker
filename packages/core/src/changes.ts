// "What changed" between two condition snapshots: which lifts and trails
// opened, closed, went on hold, were newly groomed or newly on snowmaking.
// Plain TS, no Node-only APIs.

import { moreOpenStatus, trailKey } from "./trails.ts";

/** Row shape both `lift_status` and `trail_status` rows satisfy. */
export interface TerrainRowLike {
  name: string;
  status: string | null;
  area?: string | null;
  groomed?: boolean | null;
  snowmaking?: boolean | null;
}

export type StatusChangeKind = "opened" | "closed" | "on_hold";

export interface TerrainChange {
  /** Name in the newer snapshot (or the older one for removed rows). */
  name: string;
  area: string | null;
  /** Status in the older snapshot; null when the row wasn't listed then. */
  from: string | null;
  to: string | null;
  /** The older snapshot's name, when the row was matched across a rename. */
  renamedFrom?: string;
}

export interface Rename {
  from: string;
  to: string;
}

export interface TerrainDiff {
  opened: TerrainChange[];
  closed: TerrainChange[];
  onHold: TerrainChange[];
  /** Groomed now, not groomed (or not listed) before. */
  groomed: TerrainChange[];
  /** On snowmaking now, not before. */
  snowmaking: TerrainChange[];
  /** Listed now, not before (and not matched as a rename). */
  added: TerrainChange[];
  /** Listed before, gone now. Not counted as closed: pages drop rows. */
  removed: TerrainChange[];
  renamed: Rename[];
  /** Open rows now minus open rows before; null if either list is empty. */
  netOpen: number | null;
  /**
   * True when the older snapshot listed rows but the newer one lists none
   * (a stripped page or a parse gap). Nothing is reported as closed then.
   */
  listMissing: boolean;
}

export interface SnapshotTerrain {
  lifts: readonly TerrainRowLike[];
  trails: readonly TerrainRowLike[];
}

export interface SnapshotDiff {
  lifts: TerrainDiff;
  trails: TerrainDiff;
}

interface Row {
  name: string;
  area: string | null;
  status: string | null;
  groomed: boolean;
  snowmaking: boolean;
}

/** One row per name: the first listing, with the more open status and any flags. */
function collapse(rows: readonly TerrainRowLike[]): Map<string, Row> {
  const out = new Map<string, Row>();
  for (const r of rows) {
    const key = trailKey(r.name);
    if (!key) continue;
    const kept = out.get(key);
    if (!kept) {
      out.set(key, {
        name: r.name.trim(),
        area: r.area ?? null,
        status: r.status,
        groomed: !!r.groomed,
        snowmaking: !!r.snowmaking,
      });
      continue;
    }
    kept.status = moreOpenStatus(kept.status, r.status);
    kept.groomed ||= !!r.groomed;
    kept.snowmaking ||= !!r.snowmaking;
  }
  return out;
}

const STOP_WORDS = new Set([
  "the",
  "trail",
  "run",
  "lift",
  "chair",
  "chairlift",
  "quad",
  "triple",
  "double",
  "express",
  "detachable",
]);

/** Words of a name, without parentheticals, punctuation or filler words. */
function looseWords(name: string): string[] {
  return trailKey(name)
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/'/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP_WORDS.has(w));
}

function isSubset(a: readonly string[], b: readonly string[]): boolean {
  if (a.length === 0) return false;
  const set = new Set(b);
  return a.every((w) => set.has(w));
}

/**
 * Pairs rows across the two snapshots: by exact name first, then by a looser
 * key (no punctuation, parentheticals or filler words such as "Trail"), then
 * by one name's words being contained in the other's when that pairing is
 * unique both ways. Returns pairs of keys; unpaired keys are added/removed.
 */
function match(
  before: Map<string, Row>,
  after: Map<string, Row>,
): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  const freeB = new Set(before.keys());
  const freeA = new Set(after.keys());

  for (const k of [...freeA]) {
    if (freeB.has(k)) {
      pairs.push([k, k]);
      freeB.delete(k);
      freeA.delete(k);
    }
  }

  const looseB = new Map<string, string[]>();
  for (const k of freeB) {
    const lk = looseWords(before.get(k)!.name).join(" ");
    if (!lk) continue;
    looseB.set(lk, [...(looseB.get(lk) ?? []), k]);
  }
  for (const k of [...freeA]) {
    const lk = looseWords(after.get(k)!.name).join(" ");
    const cands = looseB.get(lk);
    if (lk && cands?.length === 1) {
      pairs.push([cands[0]!, k]);
      freeB.delete(cands[0]!);
      freeA.delete(k);
      looseB.delete(lk);
    }
  }

  const words = (m: Map<string, Row>, k: string) => looseWords(m.get(k)!.name);
  const related = (b: string, a: string) => {
    const wb = words(before, b);
    const wa = words(after, a);
    return isSubset(wb, wa) || isSubset(wa, wb);
  };
  for (const a of [...freeA]) {
    const cands = [...freeB].filter((b) => related(b, a));
    if (cands.length !== 1) continue;
    const b = cands[0]!;
    const back = [...freeA].filter((x) => related(b, x));
    if (back.length !== 1) continue;
    pairs.push([b, a]);
    freeB.delete(b);
    freeA.delete(a);
  }
  return pairs;
}

function countOpen(rows: Map<string, Row>): number {
  let n = 0;
  for (const r of rows.values()) if (r.status === "open") n++;
  return n;
}

function emptyDiff(): TerrainDiff {
  return {
    opened: [],
    closed: [],
    onHold: [],
    groomed: [],
    snowmaking: [],
    added: [],
    removed: [],
    renamed: [],
    netOpen: null,
    listMissing: false,
  };
}

/** Status change of one row, or null if it isn't one we report. */
export function statusChangeKind(
  from: string | null,
  to: string | null,
): StatusChangeKind | null {
  if (from === to) return null;
  if (to === "open") return "opened";
  if (to === "hold") return "on_hold";
  // Only a lift or trail that was running can close; an unknown or newly
  // listed row that shows "closed" didn't change.
  if (to === "closed" && (from === "open" || from === "hold")) return "closed";
  return null;
}

/**
 * Differences between two lists of lift or trail rows (older first). Rows are
 * matched by name, tolerating renames; rows that disappear are listed as
 * removed, never as closed.
 */
export function diffTerrain(
  beforeRows: readonly TerrainRowLike[],
  afterRows: readonly TerrainRowLike[],
): TerrainDiff {
  const before = collapse(beforeRows);
  const after = collapse(afterRows);
  const diff = emptyDiff();
  if (after.size === 0) {
    diff.listMissing = before.size > 0;
    return diff;
  }
  if (before.size > 0) diff.netOpen = countOpen(after) - countOpen(before);

  const record = (prev: Row | null, next: Row, renamedFrom?: string) => {
    const change: TerrainChange = {
      name: next.name,
      area: next.area,
      from: prev?.status ?? null,
      to: next.status,
      ...(renamedFrom ? { renamedFrom } : {}),
    };
    const kind = statusChangeKind(change.from, change.to);
    if (kind === "opened") diff.opened.push(change);
    else if (kind === "closed") diff.closed.push(change);
    else if (kind === "on_hold") diff.onHold.push(change);
    if (next.groomed && !prev?.groomed) diff.groomed.push(change);
    if (next.snowmaking && !prev?.snowmaking) diff.snowmaking.push(change);
  };

  const paired = new Set<string>();
  const pairedBefore = new Set<string>();
  for (const [bk, ak] of match(before, after)) {
    const prev = before.get(bk)!;
    const next = after.get(ak)!;
    paired.add(ak);
    pairedBefore.add(bk);
    const renamed = bk !== ak ? prev.name : undefined;
    if (renamed) diff.renamed.push({ from: prev.name, to: next.name });
    record(prev, next, renamed);
  }
  // Keep the newer snapshot's order for everything else.
  for (const [ak, next] of after) {
    if (paired.has(ak)) continue;
    if (before.size > 0) {
      diff.added.push({
        name: next.name,
        area: next.area,
        from: null,
        to: next.status,
      });
    }
    record(null, next);
  }
  for (const [bk, prev] of before) {
    if (pairedBefore.has(bk)) continue;
    diff.removed.push({
      name: prev.name,
      area: prev.area,
      from: prev.status,
      to: null,
    });
  }
  // Re-sort the change lists into the newer snapshot's listing order.
  const order = new Map([...after.values()].map((r, i) => [r.name, i]));
  const byOrder = (a: TerrainChange, b: TerrainChange) =>
    (order.get(a.name) ?? 0) - (order.get(b.name) ?? 0);
  for (const list of [
    diff.opened,
    diff.closed,
    diff.onHold,
    diff.groomed,
    diff.snowmaking,
  ]) {
    list.sort(byOrder);
  }
  return diff;
}

/** Lift and trail differences between two snapshots (older first). */
export function diffSnapshots(
  before: SnapshotTerrain,
  after: SnapshotTerrain,
): SnapshotDiff {
  return {
    lifts: diffTerrain(before.lifts, after.lifts),
    trails: diffTerrain(before.trails, after.trails),
  };
}

/** True when nothing worth showing changed. */
export function isEmptyDiff(d: SnapshotDiff): boolean {
  const quiet = (t: TerrainDiff) =>
    t.opened.length +
      t.closed.length +
      t.onHold.length +
      t.groomed.length +
      t.snowmaking.length +
      t.added.length +
      t.removed.length +
      t.renamed.length ===
    0;
  return quiet(d.lifts) && quiet(d.trails);
}

/** Headline open counts of a snapshot, as `condition_snapshots` stores them. */
export interface OpenCounts {
  lifts_open: number | null;
  trails_open: number | null;
}

export interface NetOpenChange {
  lifts: number | null;
  trails: number | null;
}

/** Change in the resort's headline open counts; null where either side is unknown. */
export function netOpenChange(
  before: OpenCounts,
  after: OpenCounts,
): NetOpenChange {
  const d = (a: number | null, b: number | null) =>
    a == null || b == null ? null : b - a;
  return {
    lifts: d(before.lifts_open, after.lifts_open),
    trails: d(before.trails_open, after.trails_open),
  };
}

function signed(n: number, one: string, many: string): string {
  const sign = n > 0 ? "+" : "−";
  return `${sign}${Math.abs(n)} ${Math.abs(n) === 1 ? one : many}`;
}

/**
 * "+2 lifts, +6 trails", "−1 trail", or null when neither count moved (or
 * neither is known).
 */
export function formatNetOpenChange(c: NetOpenChange): string | null {
  const parts: string[] = [];
  if (c.lifts) parts.push(signed(c.lifts, "lift", "lifts"));
  if (c.trails) parts.push(signed(c.trails, "trail", "trails"));
  return parts.length ? parts.join(", ") : null;
}
