// Weekend planner ranking: given go-day scores for several mountains over a
// few days, pick the best mountain each day and order the mountains for the
// whole range. Pure, so the compare page and the morning digest can share it.

/** The part of a go-day score the ranking needs. */
export interface PlannerScore {
  score: number;
  label: string;
}

export interface PlannerMountain {
  id: number;
  name: string;
  /** Scores by local date `YYYY-MM-DD`; a missing or null entry means no forecast. */
  scores: ReadonlyMap<string, PlannerScore | null>;
}

export interface PlannerRank {
  id: number;
  /** Mean score over the range's days that have one; null when none do. */
  average: number | null;
  /** Highest single-day score in the range; null when no day has one. */
  best: number | null;
  /** How many of the range's days have a score. */
  scoredDays: number;
  /** Days in the range this mountain is the best pick on. */
  bestDays: string[];
}

export interface PlannerResult {
  /** Mountains best first. Mountains with no scores in the range come last, by name. */
  ranking: PlannerRank[];
  /**
   * The best mountain ids for each date (several on a tie). Empty when nobody
   * scores above zero that day: a closed mountain is never the pick.
   */
  bestByDate: Map<string, number[]>;
}

/**
 * Ranks mountains over `dates`.
 *
 * Range order: highest average first. Averaging only the scored days keeps a
 * missing forecast from counting as a bad day. Mountains scored on under half
 * the days rank after the rest, a mountain scored on fewer days loses ties,
 * then the best single day decides, then the name.
 */
export function rankPlanner(
  mountains: readonly PlannerMountain[],
  dates: readonly string[],
): PlannerResult {
  const bestByDate = new Map<string, number[]>();
  for (const date of dates) {
    let top = 0;
    let ids: number[] = [];
    for (const m of mountains) {
      const s = m.scores.get(date)?.score;
      if (s == null || s <= 0) continue;
      if (s > top) {
        top = s;
        ids = [m.id];
      } else if (s === top) {
        ids.push(m.id);
      }
    }
    bestByDate.set(date, ids);
  }

  const name = new Map(mountains.map((m) => [m.id, m.name]));
  const ranking: PlannerRank[] = mountains.map((m) => {
    const values = dates
      .map((d) => m.scores.get(d)?.score)
      .filter((s): s is number => s != null);
    return {
      id: m.id,
      average: values.length
        ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) /
          10
        : null,
      best: values.length ? Math.max(...values) : null,
      scoredDays: values.length,
      bestDays: dates.filter((d) => bestByDate.get(d)!.includes(m.id)),
    };
  });

  // A mountain scored on under half the days (a short forecast) goes after
  // the ones with a fuller picture, so one good day can't top a weekend.
  const thin = (r: PlannerRank) =>
    r.scoredDays > 0 && r.scoredDays * 2 < dates.length ? 1 : 0;
  ranking.sort((a, b) => {
    if (a.average != null && b.average != null && thin(a) !== thin(b)) {
      return thin(a) - thin(b);
    }
    if (a.average == null || b.average == null) {
      if (a.average != null) return -1;
      if (b.average != null) return 1;
    } else if (a.average !== b.average) {
      return b.average - a.average;
    }
    return (
      b.scoredDays - a.scoredDays ||
      (b.best ?? -1) - (a.best ?? -1) ||
      name.get(a.id)!.localeCompare(name.get(b.id)!)
    );
  });

  return { ranking, bestByDate };
}
