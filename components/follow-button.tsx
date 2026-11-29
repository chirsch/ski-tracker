"use client";

import { useActionState } from "react";
import { setFollow, type FollowState } from "@/app/follows/actions";

const initial: FollowState = { status: "idle" };

/**
 * Follow / Following toggle. A plain form, so it works before JavaScript loads;
 * with JavaScript it shows progress and any error in place.
 */
export function FollowButton({
  mountainId,
  name,
  following,
}: {
  mountainId: number;
  name: string;
  following: boolean;
}) {
  const [state, action, pending] = useActionState(setFollow, initial);
  return (
    <form action={action} className="flex shrink-0 flex-col items-end gap-1">
      <input type="hidden" name="mountain_id" value={mountainId} />
      <input type="hidden" name="follow" value={following ? "0" : "1"} />
      <button
        type="submit"
        disabled={pending}
        aria-pressed={following}
        aria-label={following ? `Unfollow ${name}` : `Follow ${name}`}
        title={following ? `Unfollow ${name}` : undefined}
        className={
          following
            ? "rounded-full bg-foreground px-3 py-1 text-sm text-background disabled:opacity-60"
            : "rounded-full border border-black/20 px-3 py-1 text-sm hover:bg-black/5 disabled:opacity-60 dark:border-white/20 dark:hover:bg-white/10"
        }
      >
        {pending
          ? following
            ? "Unfollowing…"
            : "Following…"
          : following
            ? "Following"
            : "Follow"}
      </button>
      {state.status === "error" && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-300">
          {state.message}
        </p>
      )}
    </form>
  );
}
