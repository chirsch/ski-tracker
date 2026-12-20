import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { answerChallenge } from "@/app/challenges/actions";
import { buttonClass, mutedClass } from "@/components/admin/ui";
import { ChallengeForm } from "@/components/social/challenge-form";
import { getSkiRole } from "@/lib/admin/access";
import { localDate, shortDate } from "@/lib/dashboard/format";
import { createClient } from "@/lib/supabase/server";
import {
  defaultDates,
  metricLabel,
  phaseLabel,
  phaseOf,
  type ChallengeRow,
} from "@/lib/social/challenges";
import { loadChallenges, loadSocial } from "@/lib/social/data";
import { friendLists } from "@/lib/social/friends";

export const metadata: Metadata = { title: "Challenges · Ski Tracker" };

const HOME_TIME_ZONE = "America/New_York";

export default function ChallengesPage() {
  return (
    <section className="space-y-8">
      <h1 className="text-2xl font-semibold">Challenges</h1>
      <Suspense fallback={<p className={mutedClass}>Loading…</p>}>
        <Challenges />
      </Suspense>
    </section>
  );
}

function Dates({ c }: { c: ChallengeRow }) {
  return (
    <>
      {shortDate(c.starts_on)} – {shortDate(c.ends_on)}, {c.ends_on.slice(0, 4)}
    </>
  );
}

async function Challenges() {
  const role = await getSkiRole();
  if (!role) return null;
  const [social, list, mountains] = await Promise.all([
    loadSocial(),
    loadChallenges(),
    (async () =>
      (await createClient())
        .schema("ski")
        .from("mountains")
        .select("id, name")
        .order("name"))(),
  ]);
  if (!social || !list)
    return (
      <p role="alert" className="text-red-700 dark:text-red-300">
        Couldn&apos;t load challenges. Try reloading the page.
      </p>
    );
  const today = localDate(new Date(), HOME_TIME_ZONE);
  const myStatus = new Map(
    list.players
      .filter((p) => p.user_id === social.me)
      .map((p) => [p.challenge_id, p.status]),
  );
  const nameOf = new Map(
    social.names.map((n) => [n.user_id, n.display_name.trim()]),
  );
  const invites = list.challenges.filter(
    (c) => myStatus.get(c.id) === "invited" && phaseOf(c, today) !== "finished",
  );
  const mine = list.challenges.filter((c) => myStatus.get(c.id) === "accepted");
  const current = mine.filter((c) => phaseOf(c, today) !== "finished");
  const past = mine.filter((c) => phaseOf(c, today) === "finished");
  const playerCount = (id: number) =>
    list.players.filter((p) => p.challenge_id === id && p.status === "accepted")
      .length;
  const { friends } = friendLists(social.friendships, social.names, social.me);
  const dates = defaultDates(today);

  const row = (c: ChallengeRow) => (
    <li
      key={c.id}
      className="space-y-0.5 border-t border-black/10 py-2 dark:border-white/10"
    >
      <Link
        href={`/challenges/${c.id}`}
        className="font-medium hover:underline"
      >
        {c.title}
      </Link>
      <p className={`text-sm ${mutedClass}`}>
        {metricLabel(c.metric)} · <Dates c={c} /> · {phaseLabel(c, today)} ·{" "}
        {playerCount(c.id)} {playerCount(c.id) === 1 ? "player" : "players"}
      </p>
    </li>
  );

  return (
    <>
      {invites.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Invites</h2>
          <ul>
            {invites.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 py-2 dark:border-white/10"
              >
                <div>
                  <Link
                    href={`/challenges/${c.id}`}
                    className="font-medium hover:underline"
                  >
                    {c.title}
                  </Link>
                  <p className={`text-sm ${mutedClass}`}>
                    From {nameOf.get(c.created_by) || "a member"} ·{" "}
                    {metricLabel(c.metric)} · <Dates c={c} />
                  </p>
                </div>
                <div className="flex gap-2">
                  {(["accepted", "declined"] as const).map((answer) => (
                    <form key={answer} action={answerChallenge}>
                      <input type="hidden" name="challenge_id" value={c.id} />
                      <input type="hidden" name="answer" value={answer} />
                      <button
                        type="submit"
                        aria-label={`${answer === "accepted" ? "Join" : "Decline"} ${c.title}`}
                        className={buttonClass}
                      >
                        {answer === "accepted" ? "Join" : "Decline"}
                      </button>
                    </form>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Your challenges</h2>
        {current.length === 0 ? (
          <p className={`text-sm ${mutedClass}`}>
            None running. Start one below.
          </p>
        ) : (
          <ul>{current.map(row)}</ul>
        )}
      </section>

      <details className="space-y-3" open={current.length === 0}>
        <summary className="cursor-pointer text-lg font-semibold">
          Start a challenge
        </summary>
        <div className="pt-3">
          <ChallengeForm
            friends={friends}
            mountains={(mountains.data ?? []) as { id: number; name: string }[]}
            startsOn={dates.startsOn}
            endsOn={dates.endsOn}
          />
        </div>
      </details>

      {past.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Finished</h2>
          <ul>{past.map(row)}</ul>
        </section>
      )}
    </>
  );
}
