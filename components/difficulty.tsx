import {
  difficultyKey,
  type DifficultyKey,
  type TrailBreakdown,
} from "@ski/core";

const muted = "text-black/60 dark:text-white/60";

const GLYPH: Record<DifficultyKey, { glyph: string; cls: string }> = {
  easier: { glyph: "●", cls: "text-green-700 dark:text-green-400" },
  more_difficult: { glyph: "■", cls: "text-blue-700 dark:text-blue-400" },
  most_difficult: { glyph: "◆", cls: "text-foreground" },
  expert: { glyph: "◆◆", cls: "text-foreground" },
};

/** North American trail symbol for a difficulty (decorative; pair it with words). */
export function DifficultyGlyph({ k }: { k: DifficultyKey }) {
  const d = GLYPH[k];
  return (
    <span aria-hidden className={`text-xs ${d.cls}`}>
      {d.glyph}
    </span>
  );
}

/** The resort's own difficulty word, with the trail symbol beside it. */
export function Difficulty({ value }: { value: string | null }) {
  if (!value) return <span className={muted}>–</span>;
  const k = difficultyKey(value);
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      {k && <DifficultyGlyph k={k} />}
      {value}
    </span>
  );
}

/** Compact "open / total" per difficulty, for dashboard cards. */
export function TrailBreakdownStrip({ b }: { b: TrailBreakdown }) {
  return (
    <div className="space-y-1">
      <h3 className={`text-xs uppercase tracking-wide ${muted}`}>
        Trails open by difficulty
      </h3>
      <ul className="grid grid-cols-4 gap-2 text-sm tabular-nums">
        {b.byDifficulty.map((d) => (
          <li
            key={d.key}
            title={`${d.label}: ${d.open} of ${d.total} open`}
            className="flex flex-col"
          >
            <span className="flex items-center gap-1">
              <DifficultyGlyph k={d.key} />
              <span className="font-semibold">{d.open}</span>
              <span className={muted}>/ {d.total}</span>
            </span>
            <span className={`truncate text-xs ${muted}`}>{d.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Bar({ open, total }: { open: number; total: number }) {
  const pct = total > 0 ? (open / total) * 100 : 0;
  return (
    <div
      aria-hidden
      className="h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10"
    >
      <div
        className="h-full rounded-full bg-[var(--chart-1)]"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/** Open of total per difficulty, as a small table, for the mountain page. */
export function TrailBreakdownTable({ b }: { b: TrailBreakdown }) {
  const rows = [
    ...b.byDifficulty.map((d) => ({ ...d, key: d.key as string })),
    ...(b.other.total > 0
      ? [{ key: "other", label: "Other", ...b.other }]
      : []),
  ];
  return (
    <section aria-labelledby="by-difficulty" className="space-y-2">
      <h2 id="by-difficulty" className="text-xl font-semibold">
        Trails open by difficulty
      </h2>
      <table className="w-full max-w-xl text-left text-sm">
        <thead className="sr-only">
          <tr>
            <th>Difficulty</th>
            <th>Open</th>
            <th>Share open</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d.key}>
              <th scope="row" className="w-40 py-1.5 pr-4 font-medium">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  {d.key !== "other" && (
                    <DifficultyGlyph k={d.key as DifficultyKey} />
                  )}
                  {d.label}
                </span>
              </th>
              <td className="w-24 py-1.5 pr-4 whitespace-nowrap tabular-nums">
                <span className="font-semibold">{d.open}</span>
                <span className={muted}> of {d.total}</span>
              </td>
              <td className="py-1.5">
                <Bar open={d.open} total={d.total} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={`text-sm ${muted}`}>
        Counted from the resort&apos;s trail list, each trail once
        {b.nordic.total > 0 &&
          `. Cross-country trails are left out (${b.nordic.open} of ${b.nordic.total} open)`}
        . Totals can differ from the resort&apos;s headline trail count.
      </p>
    </section>
  );
}
