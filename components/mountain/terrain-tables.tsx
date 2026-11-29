import { groupTrails, sortByStatus } from "@/lib/mountain/assemble";
import type { LiftRow, TrailRow } from "@/lib/mountain/types";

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

const DIFFICULTY: Record<string, { glyph: string; cls: string }> = {
  easier: { glyph: "●", cls: "text-green-700 dark:text-green-400" },
  "more difficult": { glyph: "■", cls: "text-blue-700 dark:text-blue-400" },
  "most difficult": { glyph: "◆", cls: "text-foreground" },
  expert: { glyph: "◆◆", cls: "text-foreground" },
};

/** North American trail symbol beside the resort's own difficulty word. */
export function Difficulty({ value }: { value: string | null }) {
  if (!value) return <span className={muted}>–</span>;
  const d = DIFFICULTY[value.toLowerCase()];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      {d && (
        <span aria-hidden className={`text-xs ${d.cls}`}>
          {d.glyph}
        </span>
      )}
      {value}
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

export function LiftTable({ lifts }: { lifts: readonly LiftRow[] }) {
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
                  <td className={`${td} whitespace-nowrap tabular-nums`}>
                    {l.hours ?? "–"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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

function TrailRows({ trails }: { trails: readonly TrailRow[] }) {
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
              <td className={`${td} font-medium`}>{t.name}</td>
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

export function TrailTable({ trails }: { trails: readonly TrailRow[] }) {
  const areas = groupTrails(trails);
  return (
    <section aria-labelledby="trails" className="space-y-2">
      <h2
        id="trails"
        className="flex items-baseline gap-2 text-xl font-semibold"
      >
        Trails {trails.length > 0 && <Count rows={trails} />}
      </h2>
      {trails.length === 0 ? (
        <p className={`text-sm ${muted}`}>No trail report yet.</p>
      ) : areas.length === 1 ? (
        <TrailRows trails={areas[0]!.trails} />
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
                <TrailRows trails={a.trails} />
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
