import Link from "next/link";
import { mutedClass } from "@/components/admin/ui";
import type { SkiDayRow } from "@/lib/ski-days/season";
import { SkiDayForm } from "./ski-day-form";

/**
 * "I skied here today" on the detail page: a disclosure holding the log form,
 * plus how many days the user has logged here this season. The panel opens
 * to the right on phones, where the actions sit on their own row at the left
 * edge, and to the left from `sm` up, where they sit at the right edge.
 */
export function LogDayButton({
  mountainId,
  today,
  seasonDays,
}: {
  mountainId: number;
  today: string;
  /** The user's days at this mountain this season. */
  seasonDays: SkiDayRow[];
}) {
  const loggedToday = seasonDays.some((d) => d.day === today);
  const n = seasonDays.length;
  return (
    <details className="group relative">
      <summary className="cursor-pointer list-none rounded-full border border-black/20 px-3 py-1 text-sm hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10 [&::-webkit-details-marker]:hidden">
        {loggedToday ? "Skied today ✓" : "I skied here today"}
      </summary>
      <div className="absolute left-0 z-10 mt-2 w-80 max-w-[calc(100vw-2rem)] sm:left-auto sm:right-0 space-y-3 rounded-xl border border-black/10 bg-background p-4 shadow-lg dark:border-white/15">
        <p className={`text-sm ${mutedClass}`}>
          {n === 0
            ? "No days here yet this season."
            : `${n} ${n === 1 ? "day" : "days"} here this season.`}{" "}
          <Link href="/season" className="underline-offset-2 hover:underline">
            My season
          </Link>
        </p>
        <SkiDayForm mountainId={mountainId} today={today} />
      </div>
    </details>
  );
}
