import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { mutedClass } from "@/components/admin/ui";
import { SeasonView } from "@/components/ski-days/season-view";
import { getSkiRole } from "@/lib/admin/access";
import { localDate } from "@/lib/dashboard/format";
import { loadMySeason } from "@/lib/ski-days/data";
import {
  parseSeason,
  seasonLabel,
  seasonsWithDays,
} from "@/lib/ski-days/season";
import { loadSocial, loadVisibilityOf } from "@/lib/social/data";
import { parseUserId, relationTo } from "@/lib/social/friends";

export const metadata: Metadata = { title: "Friend's season · Ski Tracker" };

const HOME_TIME_ZONE = "America/New_York";

export default function FriendSeasonPage(props: PageProps<"/friends/[id]">) {
  return (
    <section className="space-y-6">
      <Link href="/friends" className={`text-sm ${mutedClass} hover:underline`}>
        ← Friends
      </Link>
      <Suspense fallback={<p className={mutedClass}>Loading…</p>}>
        <FriendSeason {...props} />
      </Suspense>
    </section>
  );
}

async function FriendSeason({
  params,
  searchParams,
}: PageProps<"/friends/[id]">) {
  const id = parseUserId((await params).id);
  if (!id) notFound();
  const role = await getSkiRole();
  const social = await loadSocial();
  if (!role || !social) return null;
  if (id === social.me) {
    return (
      <p>
        That&apos;s you. See{" "}
        <Link href="/season" className="underline underline-offset-2">
          My season
        </Link>
        .
      </p>
    );
  }
  const name =
    social.names.find((n) => n.user_id === id)?.display_name.trim() ||
    "This member";
  const rel = relationTo(id, social.friendships, social.me);
  const visibility = await loadVisibilityOf(id);
  const canSee =
    visibility === "members" || (visibility === "friends" && rel === "friend");
  if (!canSee) {
    return (
      <>
        <h1 className="text-2xl font-semibold">{name}</h1>
        <p className={mutedClass}>
          {visibility === "private"
            ? `${name} keeps their season private.`
            : `${name} shares their season with friends only.`}{" "}
          {rel === "none" && "Send a friend request from the Friends page."}
          {rel === "outgoing" && "Your friend request is waiting on them."}
          {rel === "incoming" &&
            "They asked to be friends: accept on the Friends page."}
        </p>
      </>
    );
  }

  const sp = await searchParams;
  const today = localDate(new Date(), HOME_TIME_ZONE);
  const season = parseSeason(sp.season, today);
  const result = await loadMySeason(season, id);
  if (!result.ok)
    return (
      <p role="alert" className="text-red-700 dark:text-red-300">
        {result.message} Try reloading the page.
      </p>
    );
  return (
    <>
      <h1 className="text-2xl font-semibold">
        {name} <span className="font-normal">{seasonLabel(season)}</span>
      </h1>
      <SeasonView
        season={season}
        seasons={seasonsWithDays(result.allDays, today)}
        today={today}
        days={result.days}
        mountains={result.mountains}
        conditions={result.conditions}
        snow={result.snow}
        me={result.me}
        readOnly
        basePath={`/friends/${id}`}
        ownerName={name}
      />
    </>
  );
}
