import { Suspense } from "react";
import { MountainRail } from "@/components/split/mountain-rail";
import { SplitShell } from "@/components/split/split-shell";
import { loadRail } from "@/lib/split/data";
import { defaultSlug } from "@/lib/split/rail";

async function Rail() {
  const result = await loadRail();
  if (!result.ok) {
    return (
      <p role="alert" className="p-4 text-red-700 dark:text-red-300">
        {result.message} Try reloading the page.
      </p>
    );
  }
  const { mountains, followedIds, groups } = result;
  return (
    <MountainRail
      mountains={mountains}
      followedIds={followedIds ? [...followedIds] : null}
      groups={
        groups?.map((g) => ({ ...g, mountainIds: [...g.mountainIds] })) ?? null
      }
      initialSlug={defaultSlug(mountains, followedIds, groups)}
    />
  );
}

function RailSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading mountains"
      className="space-y-2 p-4"
    >
      {Array.from({ length: 8 }, (_, i) => (
        <div
          key={i}
          className="h-14 animate-pulse rounded-2xl bg-black/[0.04] dark:bg-white/[0.05]"
        />
      ))}
    </div>
  );
}

/** The split view: mountain list on the left, the picked mountain on the right. */
export default function SplitLayout({ children }: LayoutProps<"/">) {
  return (
    <SplitShell
      rail={
        <Suspense fallback={<RailSkeleton />}>
          <Rail />
        </Suspense>
      }
    >
      {children}
    </SplitShell>
  );
}
