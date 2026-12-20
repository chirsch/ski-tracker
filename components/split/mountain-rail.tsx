"use client";

import Link from "next/link";
import {
  useRouter,
  useSearchParams,
  useSelectedLayoutSegments,
} from "next/navigation";
import { parseShow } from "@/lib/dashboard/filter";
import { CLASSIC_PATH } from "@/lib/follows/view";
import {
  Fragment,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { CROWD_TEXT, crowdSummary } from "@/components/crowd";
import { WeatherIcon } from "@/components/dashboard/weather-icon";
import type { MountainGroup } from "@/lib/dashboard/filter";
import { formatInches, formatTemp } from "@/lib/dashboard/format";
import type { DashboardMountain } from "@/lib/dashboard/types";
import {
  BAND_TEXT,
  MOUNTAIN_PATH,
  DEFAULT_RAIL_SORT,
  RAIL_SORTS,
  railMountains,
  share,
  stepSlug,
  type RailSort,
} from "@/lib/split/rail";
import { ScoreRing } from "./motion";

/** A group as it crosses to the client: ids as an array. */
export interface RailGroup {
  slug: string;
  name: string;
  kind: string;
  mountainIds: number[];
}

const muted = "text-black/55 dark:text-white/55";

/** The sort switch: a pill that slides under the chosen option. */
function SortSwitch({
  value,
  onChange,
}: {
  value: RailSort;
  onChange: (v: RailSort) => void;
}) {
  const i = RAIL_SORTS.findIndex((s) => s.key === value);
  return (
    <div
      role="radiogroup"
      aria-label="Sort mountains"
      className="relative grid grid-cols-4 rounded-full bg-black/[0.05] p-0.5 text-xs dark:bg-white/[0.07]"
    >
      <span
        aria-hidden
        className="beta-spring absolute top-0.5 bottom-0.5 left-0.5 w-[calc((100%-4px)/4)] rounded-full bg-white shadow-sm dark:bg-white/15"
        style={{ transform: `translateX(${i * 100}%)` }}
      />
      {RAIL_SORTS.map((s) => (
        <button
          key={s.key}
          type="button"
          role="radio"
          aria-checked={s.key === value}
          onClick={() => onChange(s.key)}
          className={`relative z-10 rounded-full px-2 py-1 font-medium transition-colors ${
            s.key === value ? "text-foreground" : muted
          }`}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}

/** Snow figure for the row: today's new snow, else the week's. */
function snowNote(m: DashboardMountain): string | null {
  if (m.newSnow24hIn != null && m.newSnow24hIn > 0) {
    return `${formatInches(m.newSnow24hIn)} new`;
  }
  if (m.newSnow7dIn != null && m.newSnow7dIn > 0) {
    return `${formatInches(m.newSnow7dIn)} this week`;
  }
  return null;
}

function RailRow({
  m,
  active,
  pending,
  index,
  onPick,
}: {
  m: DashboardMountain;
  active: boolean;
  pending: boolean;
  index: number;
  onPick: () => void;
}) {
  const trails = share(m.trailsOpen, m.trailsTotal);
  const snow = snowNote(m);
  const tone = m.goDay ? BAND_TEXT[m.goDay.label] : BAND_TEXT.Closed;
  return (
    <Link
      href={`${MOUNTAIN_PATH}/${m.slug}`}
      data-slug={m.slug}
      aria-current={active ? "page" : undefined}
      onClick={onPick}
      className={`beta-row group relative z-10 flex items-center gap-3 rounded-2xl px-3 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60 ${
        active ? "" : "hover:bg-black/[0.035] dark:hover:bg-white/[0.04]"
      }`}
      style={{ animationDelay: `${Math.min(index, 14) * 35}ms` }}
    >
      <ScoreRing
        s={m.goDay}
        size={42}
        stroke={4}
        delay={250 + Math.min(index, 14) * 35}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate font-semibold tracking-tight">
            {m.name}
          </span>
          <span className="flex shrink-0 items-center gap-1 text-sm tabular-nums">
            <WeatherIcon code={m.weatherCode} className="text-xs" />
            {m.currentTempF != null && formatTemp(m.currentTempF)}
          </span>
        </div>
        <div
          className={`mt-0.5 flex items-center justify-between gap-2 text-xs ${muted}`}
        >
          <span className="truncate tabular-nums">
            {m.trailsOpen != null && m.trailsTotal != null
              ? `${m.trailsOpen}/${m.trailsTotal} trails`
              : m.hasReport
                ? "No trail count"
                : "No report yet"}
            {m.crowd && (
              <span title={crowdSummary(m.crowd)}>
                {" · "}
                <span className={CROWD_TEXT[m.crowd.label]}>
                  {m.crowd.label}
                  {m.crowd.basis === "live" ? " now" : ""}
                </span>
              </span>
            )}
          </span>
          {snow && (
            <span className="shrink-0 font-medium text-sky-600 tabular-nums dark:text-sky-300">
              ❄ {snow}
            </span>
          )}
        </div>
        <div
          aria-hidden
          className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]"
        >
          <div
            className={`beta-meter h-full rounded-full bg-current ${tone}`}
            style={{
              width: `${(trails ?? 0) * 100}%`,
              animationDelay: `${300 + Math.min(index, 14) * 35}ms`,
            }}
          />
        </div>
      </div>
      {pending && (
        <span
          aria-hidden
          className="absolute top-1/2 right-1.5 size-1.5 -translate-y-1/2 animate-ping rounded-full bg-sky-500"
        />
      )}
    </Link>
  );
}

/**
 * The split view's left column: every mountain as a compact row with its
 * go-day score ring, trails open and new snow. A highlight slides to the
 * chosen one; ↑/↓ move through the list.
 */
export function MountainRail({
  mountains,
  followedIds,
  groups,
  initialSlug,
}: {
  mountains: readonly DashboardMountain[];
  followedIds: readonly number[] | null;
  groups: readonly RailGroup[] | null;
  /** The mountain the panel shows before one is picked. */
  initialSlug: string | null;
}) {
  const router = useRouter();
  // ["m", "<slug>"] on a mountain's page, [] on the home page.
  const segments = useSelectedLayoutSegments();
  const segment = segments[0] === "m" ? (segments[1] ?? null) : null;
  // Old dashboard links such as /?show=epic still pick the filter.
  const requestedShow = parseShow(useSearchParams().get("show") ?? undefined);
  const [sort, setSort] = useState<RailSort>(DEFAULT_RAIL_SORT);
  const [show, setShow] = useState<string | null>(requestedShow);
  const [pending, setPending] = useState<string | null>(null);

  const followed = useMemo(
    () => (followedIds ? new Set(followedIds) : null),
    [followedIds],
  );
  const groupSets = useMemo<MountainGroup[] | null>(
    () =>
      groups
        ? groups.map((g) => ({ ...g, mountainIds: new Set(g.mountainIds) }))
        : null,
    [groups],
  );
  const { shown, sections, current } = useMemo(
    () => railMountains(mountains, followed, groupSets, show, sort),
    [mountains, followed, groupSets, show, sort],
  );

  const routeSlug = segment ? decodeURIComponent(segment) : initialSlug;
  // Drop the optimistic pick once the route has caught up with it. Watch the
  // URL segment, not routeSlug: going from / to the mountain / already shows
  // leaves routeSlug unchanged, which used to leave the pick (and its blinking
  // dot) stuck.
  const [seenSegment, setSeenSegment] = useState(segment);
  if (seenSegment !== segment) {
    setSeenSegment(segment);
    setPending(null);
  }
  const selected = pending ?? routeSlug;

  // The highlight behind the selected row slides from row to row.
  const listRef = useRef<HTMLUListElement>(null);
  const [mark, setMark] = useState<{ top: number; height: number } | null>(
    null,
  );
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => {
      const el = list.querySelector<HTMLElement>(
        `[data-slug="${CSS.escape(selected ?? "")}"]`,
      );
      setMark(el ? { top: el.offsetTop, height: el.offsetHeight } : null);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(list);
    return () => ro.disconnect();
  }, [selected, shown]);

  const go = (slug: string | null) => {
    if (!slug || slug === selected) return;
    setPending(slug);
    router.push(`${MOUNTAIN_PATH}/${slug}`);
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-slug="${CSS.escape(slug)}"]`,
    );
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    go(
      stepSlug(
        shown.map((m) => m.slug),
        selected,
        e.key === "ArrowDown" ? 1 : -1,
      ),
    );
  };

  return (
    <nav aria-label="Mountains" className="flex h-full flex-col">
      <div className="space-y-3 px-4 pt-5 pb-3">
        <div className="flex items-baseline justify-between">
          <h1 className="text-xl font-semibold tracking-tight">Mountains</h1>
          <span className={`text-xs tabular-nums ${muted}`}>
            {shown.length} shown
          </span>
        </div>
        <label className="block">
          <span className="sr-only">Show</span>
          <select
            value={current}
            onChange={(e) => setShow(e.target.value)}
            className="w-full appearance-none rounded-xl border border-black/10 bg-transparent px-3 py-1.5 text-sm font-medium dark:border-white/15"
          >
            {sections.map((sec, i) =>
              sec.label ? (
                <optgroup key={sec.label} label={sec.label}>
                  {sec.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label} ({o.count})
                    </option>
                  ))}
                </optgroup>
              ) : (
                <Fragment key={`built-in-${i}`}>
                  {sec.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label} ({o.count})
                    </option>
                  ))}
                </Fragment>
              ),
            )}
          </select>
        </label>
        <SortSwitch value={sort} onChange={setSort} />
      </div>

      <div className="beta-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-6">
        {shown.length === 0 ? (
          <p className={`px-3 py-6 text-sm ${muted}`}>
            You aren&apos;t following any mountains yet. Pick All mountains
            above.
          </p>
        ) : (
          <ul
            ref={listRef}
            onKeyDown={onKeyDown}
            className="relative space-y-0.5"
            key={`${current}-${sort}`}
          >
            {mark && (
              <li
                aria-hidden
                className="beta-spring beta-mark pointer-events-none absolute inset-x-0 top-0 rounded-2xl"
                style={{
                  transform: `translateY(${mark.top}px)`,
                  height: mark.height,
                }}
              />
            )}
            {shown.map((m, i) => (
              <li key={m.id}>
                <RailRow
                  m={m}
                  index={i}
                  active={m.slug === selected}
                  pending={m.slug === pending}
                  onPick={() => {
                    // Tapping the mountain already open doesn't navigate.
                    if (m.slug !== segment) setPending(m.slug);
                  }}
                />
              </li>
            ))}
          </ul>
        )}
        <p className={`px-3 pt-6 text-xs ${muted}`}>
          <Link href={CLASSIC_PATH} className="underline underline-offset-2">
            Card view
          </Link>{" "}
          shows every mountain as a full card.
        </p>
      </div>
    </nav>
  );
}
