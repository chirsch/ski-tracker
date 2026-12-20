import { Suspense } from "react";
import { MountainPanel } from "@/components/beta/mountain-panel";
import { PanelSkeleton } from "@/components/beta/panel-skeleton";
import { loadRail } from "@/lib/beta/data";
import { defaultSlug } from "@/lib/beta/rail";
import { DEFAULT_CHANGES_MODE } from "@/lib/mountain/changes";
import { DEFAULT_RANGE } from "@/lib/mountain/history";

async function TopMountain() {
  const result = await loadRail();
  if (!result.ok) return null;
  const slug = defaultSlug(result.mountains, result.followedIds, result.groups);
  if (!slug) {
    return <p className="text-sm">No mountains are being tracked yet.</p>;
  }
  return (
    <MountainPanel
      slug={slug}
      range={DEFAULT_RANGE}
      compare={false}
      changes={DEFAULT_CHANGES_MODE}
      picked={false}
    />
  );
}

/**
 * Before a mountain is picked, wide screens open on the best go-day score;
 * phones show only the list (the layout hides this side).
 */
export default function BetaIndex() {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <TopMountain />
    </Suspense>
  );
}
