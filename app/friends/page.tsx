import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { acceptFriendRequest, removeFriendship } from "@/app/friends/actions";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { buttonClass, inputClass, mutedClass } from "@/components/admin/ui";
import { DisplayNameForm } from "@/components/ski-days/display-name-form";
import { AddFriendButton } from "@/components/social/add-friend-button";
import { SharingForm } from "@/components/social/sharing-form";
import { getSkiRole } from "@/lib/admin/access";
import { loadSocial } from "@/lib/social/data";
import {
  SEARCH_MAX,
  cleanSearch,
  friendLists,
  relationTo,
  searchMembers,
  type Person,
} from "@/lib/social/friends";

export const metadata: Metadata = { title: "Friends · Ski Tracker" };

export default function FriendsPage(props: PageProps<"/friends">) {
  return (
    <section className="space-y-8">
      <h1 className="text-2xl font-semibold">Friends</h1>
      <Suspense fallback={<p className={mutedClass}>Loading…</p>}>
        <Friends {...props} />
      </Suspense>
    </section>
  );
}

function PersonRow({
  person,
  children,
}: {
  person: Person;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 border-t border-black/10 py-2 dark:border-white/10">
      <span className="font-medium">{person.name}</span>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </li>
  );
}

async function Friends({ searchParams }: PageProps<"/friends">) {
  const role = await getSkiRole();
  if (!role) return null;
  const social = await loadSocial();
  if (!social)
    return (
      <p role="alert" className="text-red-700 dark:text-red-300">
        Couldn&apos;t load your friends. Try reloading the page.
      </p>
    );
  const { me, names, friendships, visibility } = social;
  const lists = friendLists(friendships, names, me);
  const q = cleanSearch((await searchParams).q);
  const results = searchMembers(names, q, me);
  const myName = names.find((n) => n.user_id === me)?.display_name ?? null;

  return (
    <>
      {!myName && (
        <div className="space-y-2 rounded-xl border border-black/10 p-4 dark:border-white/15">
          <p className="text-sm">
            Set a name so friends can find you. Members without one don&apos;t
            show up in search.
          </p>
          <DisplayNameForm current={null} />
        </div>
      )}

      {lists.incoming.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Requests</h2>
          <ul>
            {lists.incoming.map((p) => (
              <PersonRow key={p.userId} person={p}>
                <form action={acceptFriendRequest}>
                  <input type="hidden" name="user_id" value={p.userId} />
                  <button
                    type="submit"
                    aria-label={`Accept ${p.name}`}
                    className={buttonClass}
                  >
                    Accept
                  </button>
                </form>
                <form action={removeFriendship}>
                  <input type="hidden" name="user_id" value={p.userId} />
                  <button
                    type="submit"
                    aria-label={`Decline ${p.name}`}
                    className={buttonClass}
                  >
                    Decline
                  </button>
                </form>
              </PersonRow>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Your friends</h2>
        {lists.friends.length === 0 ? (
          <p className={`text-sm ${mutedClass}`}>
            No friends yet. Search for someone below.
          </p>
        ) : (
          <ul>
            {lists.friends.map((p) => (
              <PersonRow key={p.userId} person={p}>
                <Link
                  href={`/friends/${p.userId}`}
                  className="text-sm underline underline-offset-2"
                >
                  Season
                </Link>
                <form action={removeFriendship}>
                  <input type="hidden" name="user_id" value={p.userId} />
                  <ConfirmButton
                    confirm={`Remove ${p.name} from your friends?`}
                    label={`Unfriend ${p.name}`}
                  >
                    Unfriend
                  </ConfirmButton>
                </form>
              </PersonRow>
            ))}
          </ul>
        )}
        {lists.outgoing.length > 0 && (
          <>
            <h3 className={`pt-2 text-sm ${mutedClass}`}>Waiting on</h3>
            <ul>
              {lists.outgoing.map((p) => (
                <PersonRow key={p.userId} person={p}>
                  <form action={removeFriendship}>
                    <input type="hidden" name="user_id" value={p.userId} />
                    <button
                      type="submit"
                      aria-label={`Cancel request to ${p.name}`}
                      className={buttonClass}
                    >
                      Cancel
                    </button>
                  </form>
                </PersonRow>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Find people</h2>
        <form role="search" className="flex max-w-sm gap-2">
          <label htmlFor="friend-search" className="sr-only">
            Name
          </label>
          <input
            id="friend-search"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={SEARCH_MAX}
            placeholder="Search by name"
            className={`${inputClass} min-w-0`}
          />
          <button type="submit" className={buttonClass}>
            Search
          </button>
        </form>
        {q &&
          (results.length === 0 ? (
            <p className={`text-sm ${mutedClass}`}>
              Nobody named “{q}”. They may not have set a name yet, or may not
              use Ski Tracker. An admin can invite new people.
            </p>
          ) : (
            <ul>
              {results.map((p) => {
                const rel = relationTo(p.userId, friendships, me);
                return (
                  <PersonRow key={p.userId} person={p}>
                    {rel === "none" && (
                      <AddFriendButton userId={p.userId} name={p.name} />
                    )}
                    {rel === "friend" && (
                      <span className={`text-sm ${mutedClass}`}>Friends</span>
                    )}
                    {rel === "outgoing" && (
                      <span className={`text-sm ${mutedClass}`}>
                        Request sent
                      </span>
                    )}
                    {rel === "incoming" && (
                      <span className={`text-sm ${mutedClass}`}>
                        Asked you. See Requests above.
                      </span>
                    )}
                  </PersonRow>
                );
              })}
            </ul>
          ))}
      </section>

      <section className="space-y-2 rounded-xl border border-black/10 p-4 dark:border-white/15">
        <SharingForm current={visibility} />
        {myName && (
          <div className="pt-2">
            <DisplayNameForm current={myName} />
          </div>
        )}
      </section>

      <p className="text-sm">
        <Link href="/challenges" className="underline underline-offset-2">
          Challenges
        </Link>{" "}
        <span className={mutedClass}>
          · compete with friends on days out or mountains skied.
        </span>
      </p>
    </>
  );
}
