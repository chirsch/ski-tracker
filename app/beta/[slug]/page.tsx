import { MountainPanel } from "@/components/beta/mountain-panel";
import { parseChangesMode } from "@/lib/mountain/changes";
import { parseCompare, parseRange } from "@/lib/mountain/history";

export default async function BetaMountain({
  params,
  searchParams,
}: PageProps<"/beta/[slug]">) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  return (
    <MountainPanel
      slug={slug}
      range={parseRange(sp.range)}
      compare={parseCompare(sp.compare)}
      changes={parseChangesMode(sp.changes)}
    />
  );
}
