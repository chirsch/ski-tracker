/** Placeholder for the right panel while a mountain loads. */
export function PanelSkeleton({ picked = false }: { picked?: boolean }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading mountain"
      data-beta-picked={picked || undefined}
      className="space-y-6"
    >
      <div className="beta-shimmer h-[26rem] rounded-[28px]" />
      <div className="beta-shimmer h-36 rounded-2xl" />
      <div className="beta-shimmer h-64 rounded-2xl" />
    </div>
  );
}
