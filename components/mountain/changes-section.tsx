import Link from "next/link";
import {
  formatNetOpenChange,
  type TerrainChange,
  type TerrainDiff,
} from "@ski/core";
import { localDate, relativeTime, shortDate } from "@/lib/dashboard/format";
import {
  CHANGES_LABELS,
  DEFAULT_CHANGES_MODE,
  type ChangesMode,
  type ChangesView,
} from "@/lib/mountain/changes";

const muted = "text-black/60 dark:text-white/60";
const pill =
  "rounded-full border border-black/20 px-3 py-1 hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10";
const pillActive = "rounded-full bg-foreground px-3 py-1 text-background";

const MODES: ChangesMode[] = ["yesterday", "last"];

/** Keeps the page's other choices (history range, comparison) in the link. */
function href(path: string, mode: ChangesMode, keep: URLSearchParams) {
  const q = new URLSearchParams(keep);
  if (mode === DEFAULT_CHANGES_MODE) q.delete("changes");
  else q.set("changes", mode);
  const s = q.toString();
  return `${path}${s ? `?${s}` : ""}`;
}

function nameOf(c: TerrainChange) {
  return c.renamedFrom ? `${c.name} (was ${c.renamedFrom})` : c.name;
}

interface Group {
  label: string;
  items: string[];
  tone?: string;
}

function groupsOf(d: TerrainDiff, trails: boolean): Group[] {
  const opened = new Set(d.opened.map((c) => c.name));
  const groups: Group[] = [
    {
      label: "Opened",
      items: d.opened.map(nameOf),
      tone: "text-green-700 dark:text-green-400",
    },
    {
      label: "Closed",
      items: d.closed.map(nameOf),
      tone: "text-red-700 dark:text-red-400",
    },
    {
      label: "On hold",
      items: d.onHold.map(nameOf),
      tone: "text-amber-700 dark:text-amber-400",
    },
  ];
  if (trails) {
    groups.push(
      { label: "Newly groomed", items: d.groomed.map((c) => c.name) },
      { label: "Newly on snowmaking", items: d.snowmaking.map((c) => c.name) },
    );
  }
  groups.push(
    {
      label: "Renamed",
      items: d.renamed
        .filter((r) => !opened.has(r.to))
        .map((r) => `${r.from} → ${r.to}`),
    },
    {
      label: "Newly listed",
      items: d.added.filter((c) => !opened.has(c.name)).map((c) => c.name),
    },
    { label: "No longer listed", items: d.removed.map((c) => c.name) },
  );
  return groups.filter((g) => g.items.length > 0);
}

function Kind({
  title,
  diff,
  trails,
}: {
  title: string;
  diff: TerrainDiff;
  trails: boolean;
}) {
  const groups = groupsOf(diff, trails);
  if (groups.length === 0 && !diff.listMissing) return null;
  return (
    <div className="space-y-2">
      <h3 className="font-medium">{title}</h3>
      {diff.listMissing && (
        <p className={`text-sm ${muted}`}>
          The latest report doesn&apos;t list any {title.toLowerCase()}.
        </p>
      )}
      <dl className="space-y-1 text-sm">
        {groups.map((g) => (
          <div key={g.label} className="flex flex-wrap gap-x-2">
            <dt className={`font-medium ${g.tone ?? ""}`}>
              {g.label} ({g.items.length}):
            </dt>
            <dd>{g.items.join(", ")}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Baseline({
  view,
  now,
  timeZone,
}: {
  view: ChangesView;
  now: Date;
  timeZone: string;
}) {
  const b = view.baseline;
  if (!b) return null;
  const at = b.report_updated_at ?? b.observed_at;
  const day = localDate(new Date(at), timeZone);
  return (
    <p className={`text-sm ${muted}`}>
      Compared with the report {b.report_updated_at ? "updated" : "seen"}{" "}
      <time dateTime={at}>
        {relativeTime(at, now)}
        {day !== localDate(now, timeZone) && ` (${shortDate(day)})`}
      </time>
    </p>
  );
}

/**
 * Lifts and trails that opened, closed, went on hold, were groomed or got
 * snowmaking since yesterday or since the previous report.
 */
export function ChangesSection({
  slug,
  view,
  now,
  timeZone,
  keep = new URLSearchParams(),
  basePath = "/m",
}: {
  slug: string;
  /** Where the mountain's page lives; the split view uses its own. */
  basePath?: string;
  view: ChangesView;
  now: Date;
  timeZone: string;
  /** Other query parameters the switch links should keep. */
  keep?: URLSearchParams;
}) {
  const since = CHANGES_LABELS[view.mode].toLowerCase();
  const summary = view.net ? formatNetOpenChange(view.net) : null;
  return (
    <section aria-labelledby="changes" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="changes" className="text-xl font-semibold">
          What changed
        </h2>
        <nav aria-label="Compare with" className="flex flex-wrap gap-2 text-sm">
          {MODES.map((mode) => (
            <Link
              key={mode}
              href={href(`${basePath}/${slug}`, mode, keep)}
              aria-current={mode === view.mode ? "page" : undefined}
              scroll={false}
              className={mode === view.mode ? pillActive : pill}
            >
              {CHANGES_LABELS[mode]}
            </Link>
          ))}
        </nav>
      </div>
      {!view.baseline || !view.diff ? (
        <p className={`text-sm ${muted}`}>
          No earlier report to compare with yet.
        </p>
      ) : (
        <>
          <Baseline view={view} now={now} timeZone={timeZone} />
          {view.empty ? (
            <p>No lift or trail changes {since}.</p>
          ) : (
            <>
              {summary && (
                <p className="font-medium tabular-nums">
                  {summary} open {since}
                </p>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Kind title="Lifts" diff={view.diff.lifts} trails={false} />
                <Kind title="Trails" diff={view.diff.trails} trails />
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
