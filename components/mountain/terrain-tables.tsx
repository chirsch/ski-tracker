import Link from "next/link";
import { trailKey } from "@ski/core";
import { Difficulty } from "@/components/difficulty";
import { groupTrails, sortByStatus } from "@/lib/mountain/assemble";
import type { LiftRow, TrailRow } from "@/lib/mountain/types";
import type { CurrentWaits } from "@/lib/lift-waits";
import type { FollowedTrail } from "@/lib/trail-follows/view";
import { TrailFollowButton } from "./trail-follow-button";

/** Lets the viewer follow trails; absent when follows can't be read. */
export interface TrailFollowProps {
  mountainId: number;
  followed: readonly FollowedTrail[];
}

const muted = "text-black/60 dark:text-white/60";
const th = "py-1.5 pr-4 font-medium";
const td = "py-1.5 pr-4";

const STATUS: Record<string, { label: string; glyph: string; cls: string }> = {
  open: {
    label: "Open",
    glyph: "●",
    cls: "text-green-700 dark:text-green-400",
  },
  hold: {
    label: "On hold",
    glyph: "●",
    cls: "text-amber-700 dark:text-amber-300",
  },
  closed: { label: "Closed", glyph: "○", cls: muted },
};

/** Status as a glyph plus a word, so it never relies on color alone. */
export function StatusBadge({ status }: { status: string | null }) {
  const s = STATUS[status ?? ""] ?? {
    label: "Unknown",
    glyph: "?",
    cls: muted,
  };
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap ${s.cls}`}
    >
      <span aria-hidden>{s.glyph}</span>
      {s.label}
    </span>
  );
}

function Count({ rows }: { rows: readonly { status: string | null }[] }) {
  const open = rows.filter((r) => r.status === "open").length;
  return (
    <span className={`text-sm font-normal ${muted}`}>
      {open} of {rows.length} open
    </span>
  );
}

export function LiftTable({
  lifts,
  waits = null,
  timeZone,
}: {
  lifts: readonly LiftRow[];
  /** Live waits, where the resort publishes them; adds a Wait column. */
  waits?: CurrentWaits | null;
  timeZone?: string;
}) {
  const showWait = waits != null && waits.byLift.size > 0;
  return (
    <section aria-labelledby="lifts" className="space-y-2">
      <h2
        id="lifts"
        className="flex items-baseline gap-2 text-xl font-semibold"
      >
        Lifts {lifts.length > 0 && <Count rows={lifts} />}
      </h2>
      {lifts.length === 0 ? (
        <p className={`text-sm ${muted}`}>No lift report yet.</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-black/10 dark:border-white/10">
                <th className={th}>Lift</th>
                <th className={th}>Type</th>
                <th className={th}>Status</th>
                {showWait && <th className={th}>Wait</th>}
                <th className={th}>Hours</th>
              </tr>
            </thead>
            <tbody>
              {sortByStatus(lifts).map((l) => (
                <tr
                  key={l.id}
                  className="border-b border-black/5 dark:border-white/5"
                >
                  <td className={`${td} font-medium`}>{l.name}</td>
                  <td className={td}>{l.type ?? "–"}</td>
                  <td className={td}>
                    <StatusBadge status={l.status} />
                  </td>
                  {showWait && (
                    <td className={`${td} whitespace-nowrap tabular-nums`}>
                      {l.status === "open" && waits.byLift.has(l.name)
                        ? `${waits.byLift.get(l.name)} min`
                        : "–"}
                    </td>
                  )}
                  <td className={`${td} whitespace-nowrap tabular-nums`}>
                    {l.hours ?? "–"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {showWait && (
        <p className={`text-xs ${muted}`}>
          Lift-line waits as the resort published them at{" "}
          {new Date(waits.observedAt).toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "2-digit",
            timeZone,
          })}
          ; average {waits.average} min.
        </p>
      )}
    </section>
  );
}

function Check({ on, label }: { on: boolean; label: string }) {
  return on ? (
    <span title={label}>
      <span aria-hidden>✓</span>
      <span className="sr-only">{label}</span>
    </span>
  ) : (
    <span className={muted}>
      <span aria-hidden>–</span>
      <span className="sr-only">No</span>
    </span>
  );
}

function TrailRows({
  trails,
  follow,
  keys,
}: {
  trails: readonly TrailRow[];
  follow?: TrailFollowProps;
  keys: ReadonlySet<string>;
}) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-black/10 dark:border-white/10">
            <th className={th}>Trail</th>
            <th className={th}>Difficulty</th>
            <th className={th}>Status</th>
            <th className={`${th} text-center`}>Groomed</th>
            <th className={`${th} text-center`}>Snowmaking</th>
          </tr>
        </thead>
        <tbody>
          {trails.map((t) => (
            <tr
              key={t.id}
              className="border-b border-black/5 dark:border-white/5"
            >
              <td className={`${td} font-medium`}>
                {follow ? (
                  <TrailFollowButton
                    mountainId={follow.mountainId}
                    name={t.name}
                    following={keys.has(trailKey(t.name))}
                  />
                ) : (
                  t.name
                )}
              </td>
              <td className={td}>
                <Difficulty value={t.difficulty} />
              </td>
              <td className={td}>
                <StatusBadge status={t.status} />
              </td>
              <td className={`${td} text-center`}>
                <Check on={t.groomed} label="Groomed" />
              </td>
              <td className={`${td} text-center`}>
                <Check on={t.snowmaking} label="Snowmaking" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FollowedSummary({ follow }: { follow: TrailFollowProps }) {
  if (follow.followed.length === 0) {
    return (
      <p className={`text-sm ${muted}`}>
        Click a trail to follow it. You&apos;ll get an alert when it opens,
        closes or goes on hold (set where alerts go on the{" "}
        <Link href="/alerts" className="underline underline-offset-2">
          Alerts
        </Link>{" "}
        page).
      </p>
    );
  }
  return (
    <div className="rounded-lg border border-black/10 px-3 py-2 text-sm dark:border-white/10">
      <h3 className="font-medium">Trails you follow</h3>
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
        {follow.followed.map((f) => (
          <li key={f.key} className="flex items-center gap-2">
            <TrailFollowButton
              mountainId={follow.mountainId}
              name={f.name}
              following
            />
            {f.status ? (
              <StatusBadge status={f.status} />
            ) : (
              <span className={muted}>Not in today&apos;s report</span>
            )}
          </li>
        ))}
      </ul>
      <p className={`mt-1 ${muted}`}>
        Alerts go to the channels on your{" "}
        <Link href="/alerts" className="underline underline-offset-2">
          Alerts
        </Link>{" "}
        page.
      </p>
    </div>
  );
}

export function TrailTable({
  trails,
  follow,
}: {
  trails: readonly TrailRow[];
  follow?: TrailFollowProps;
}) {
  const areas = groupTrails(trails);
  const keys = new Set(follow?.followed.map((f) => f.key));
  return (
    <section aria-labelledby="trails" className="space-y-2">
      <h2
        id="trails"
        className="flex items-baseline gap-2 text-xl font-semibold"
      >
        Trails {trails.length > 0 && <Count rows={trails} />}
      </h2>
      {follow && <FollowedSummary follow={follow} />}
      {trails.length === 0 ? (
        <p className={`text-sm ${muted}`}>No trail report yet.</p>
      ) : areas.length === 1 ? (
        <TrailRows trails={areas[0]!.trails} follow={follow} keys={keys} />
      ) : (
        <div className="space-y-2">
          {areas.map((a) => (
            <details
              key={a.area ?? "other"}
              open={a.open > 0}
              className="rounded-lg border border-black/10 px-3 py-2 dark:border-white/10"
            >
              <summary className="cursor-pointer font-medium">
                {a.area ?? "Other trails"}{" "}
                <span className={`font-normal ${muted}`}>
                  {a.open} of {a.trails.length} open
                </span>
              </summary>
              <div className="mt-2">
                <TrailRows trails={a.trails} follow={follow} keys={keys} />
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
