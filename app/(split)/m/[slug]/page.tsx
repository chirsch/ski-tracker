import type { Metadata } from "next";
import { MountainPanel } from "@/components/split/mountain-panel";
import { parseChangesMode } from "@/lib/mountain/changes";
import { parseCompare, parseRange } from "@/lib/mountain/history";

export async function generateMetadata({
  params,
}: PageProps<"/m/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  // The slug is all we know without a query; the page sets nothing private here.
  const name = slug
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
  return { title: `${name} · Ski Tracker` };
}

/** One mountain in the split view's right panel; the list stays on the left. */
export default async function MountainPage({
  params,
  searchParams,
}: PageProps<"/m/[slug]">) {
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
