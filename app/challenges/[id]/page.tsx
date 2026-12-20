import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  answerChallenge,
  deleteChallenge,
  inviteToChallenge,
  removePlayer,
} from "@/app/challenges/actions";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { buttonClass, mutedClass } from "@/components/admin/ui";
import { getSkiRole } from "@/lib/admin/access";
import { localDate, shortDate } from "@/lib/dashboard/format";
import { createClient } from "@/lib/supabase/server";
import {
  metricLabel,
  phaseLabel,
  phaseOf,
  rankStandings,
  scoreLabel,
} from "@/lib/social/challenges";
import { loadChallenge, loadSocial } from "@/lib/social/data";
import { friendLists } from "@/lib/social/friends";

export const metadata: Metadata = { title: "Challenge · Ski Tracker" };

const HOME_TIME_ZONE = "America/New_York";

export default function ChallengePage(props: PageProps<"/challenges/[id]">) {
  return (
    <section className="space-y-6">
      <Link
        href="/challenges"
        className={`text-sm ${mutedClass} hover:underline`}
      >
        ← Challenges
      </Link>
      <Suspense fallback={<p className={mutedClass}>Loading…</p>}>
        <Challenge {...props} />
      </Suspense>
    </section>
  );
}

async function Challenge({ params }: PageProps<"/challenges/[id]">) {
  const raw = (await params).id;
  if (!/^[1-9][0-9]{0,15}$/.test(raw)) notFound();
  const id = Number(raw);
  const role = await getSkiRole();
  if (!role) return null;
  const [social, detail] = await Promise.all([loadSocial(), loadChallenge(id)]);
  if (!social) return null;
  if (!detail) notFound();
  const { challenge: c, players } = detail;
  const today = localDate(new Date(), HOME_TIME_ZONE);
  const phase = phaseOf(c, today);
  const nameOf = new Map(
    social.names.map((n) => [n.user_id, n.display_name.trim()]),
  );
  const isCreator = c.created_by === social.me;
  const myStatus = players.find((p) => p.user_id === social.me)?.status;
  const standings = rankStandings(detail.standings, social.names, social.me);
  const max = Math.max(1, ...standings.map((s) => s.score));
  const pending = players.filter((p) => p.status === "invited");
  const declined = players.filter((p) => p.status === "declined");
  const inChallenge = new Set(players.map((p) => p.user_id));
  const invitable = friendLists(
    social.friendships,
    social.names,
    social.me,
  ).friends.filter((f) => !inChallenge.has(f.userId));
  let mountainName: string | null = null;
  if (c.mountain_id) {
    const { data } = await (
      await createClient()
    )
      .schema("ski")
      .from("mountains")
      .select("name")
      .eq("id", c.mountain_id)
      .maybeSingle();
    mountainName = data?.name ?? null;
  }
  const leader = standings[0];

  return (
    <>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">{c.title}</h1>
        <p className={mutedClass}>
          {metricLabel(c.metric)}
          {mountainName ? ` (${mountainName})` : ""} · {shortDate(c.starts_on)}{" "}
          – {shortDate(c.ends_on)}, {c.ends_on.slice(0, 4)} ·{" "}
          {phaseLabel(c, today)} · started by{" "}
          {isCreator ? "you" : nameOf.get(c.created_by) || "a member"}
        </p>
      </div>

      {myStatus === "invited" && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-black/10 p-4 dark:border-white/15">
          <span className="text-sm">You&apos;re invited.</span>
          {(["accepted", "declined"] as const).map((answer) => (
            <form key={answer} action={answerChallenge}>
              <input type="hidden" name="challenge_id" value={c.id} />
              <input type="hidden" name="answer" value={answer} />
              <button type="submit" className={buttonClass}>
                {answer === "accepted" ? "Join" : "Decline"}
              </button>
            </form>
          ))}
        </div>
      )}

      <section className="space-y-2" aria-labelledby="standings-title">
        <h2 id="standings-title" className="text-lg font-semibold">
          {phase === "finished" ? "Final standings" : "Standings"}
        </h2>
        {phase === "finished" && leader && leader.score > 0 && (
          <p>
            🏆 {leader.isMe ? "You won" : `${leader.name} won`} with{" "}
            {scoreLabel(c.metric, leader.score)}.
          </p>
        )}
        <ol className="max-w-2xl space-y-1">
          {standings.map((s) => {
            const label = `${s.rank}. ${s.name}: ${scoreLabel(c.metric, s.score)}`;
            return (
              <li
                key={s.userId}
                className="grid grid-cols-[1.5rem_minmax(0,7rem)_minmax(0,1fr)] items-center gap-2 text-sm sm:grid-cols-[1.5rem_minmax(0,10rem)_minmax(0,1fr)]"
              >
                <span className={`tabular-nums ${mutedClass}`}>{s.rank}</span>
                <span
                  className={`truncate ${s.isMe ? "font-semibold" : ""}`}
                  title={s.name}
                >
                  {s.name}
                </span>
                <div className="flex items-center gap-2" title={label}>
                  <div
                    role="img"
                    aria-label={label}
                    className="h-5 rounded-r"
                    style={{
                      width: `calc((100% - 2.5rem) * ${s.score / max})`,
                      minWidth: "4px",
                      background: s.isMe
                        ? "var(--chart-1)"
                        : "var(--chart-past)",
                    }}
                  />
                  <span className="tabular-nums" aria-hidden>
                    {s.score}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
        <p className={`text-sm ${mutedClass}`}>
          Counted from the ski days each player logs
          {phase === "upcoming" ? " once it starts" : ""}. Log a day from a
          mountain&apos;s page.
        </p>
      </section>

      {(pending.length > 0 || declined.length > 0) && (
        <section className="space-y-1 text-sm">
          {pending.length > 0 && (
            <p>
              <span className={mutedClass}>Invited: </span>
              {pending
                .map((p) => nameOf.get(p.user_id) || "Unnamed member")
                .join(", ")}
            </p>
          )}
          {declined.length > 0 && (
            <p>
              <span className={mutedClass}>Declined: </span>
              {declined
                .map((p) => nameOf.get(p.user_id) || "Unnamed member")
                .join(", ")}
            </p>
          )}
        </section>
      )}

      {isCreator && phase !== "finished" && invitable.length > 0 && (
        <form action={inviteToChallenge} className="space-y-2">
          <input type="hidden" name="challenge_id" value={c.id} />
          <fieldset className="space-y-1">
            <legend className="font-medium">Invite more friends</legend>
            {invitable.map((f) => (
              <label key={f.userId} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="invite" value={f.userId} />
                {f.name}
              </label>
            ))}
          </fieldset>
          <button type="submit" className={buttonClass}>
            Invite
          </button>
        </form>
      )}

      <div className="flex flex-wrap gap-2 pt-2">
        {isCreator ? (
          <form action={deleteChallenge}>
            <input type="hidden" name="challenge_id" value={c.id} />
            <ConfirmButton confirm={`Delete “${c.title}” for everyone?`}>
              Delete challenge
            </ConfirmButton>
          </form>
        ) : myStatus === "accepted" ? (
          <form action={removePlayer}>
            <input type="hidden" name="challenge_id" value={c.id} />
            <ConfirmButton confirm={`Leave “${c.title}”?`}>Leave</ConfirmButton>
          </form>
        ) : null}
      </div>
    </>
  );
}
