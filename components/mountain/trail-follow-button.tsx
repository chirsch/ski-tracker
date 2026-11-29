"use client";

import { useActionState } from "react";
import {
  setTrailFollow,
  type TrailFollowState,
} from "@/app/trail-follows/actions";

const initial: TrailFollowState = { status: "idle" };

/**
 * The trail's name as a follow toggle: click a run to follow it and get an
 * alert when it opens, closes or goes on hold. A plain form, so it works
 * before JavaScript loads.
 */
export function TrailFollowButton({
  mountainId,
  name,
  following,
}: {
  mountainId: number;
  name: string;
  following: boolean;
}) {
  const [state, action, pending] = useActionState(setTrailFollow, initial);
  const busy = pending ? !following : following;
  return (
    <form action={action}>
      <input type="hidden" name="mountain_id" value={mountainId} />
      <input type="hidden" name="trail_name" value={name} />
      <input type="hidden" name="follow" value={following ? "0" : "1"} />
      <button
        type="submit"
        disabled={pending}
        aria-pressed={following}
        title={
          following
            ? `Following ${name}: you get an alert when its status changes. Click to unfollow.`
            : `Follow ${name} to get an alert when it opens or closes`
        }
        className="group inline-flex items-center gap-1.5 text-left font-medium hover:underline disabled:opacity-60"
      >
        <span
          aria-hidden
          className={
            busy
              ? "text-amber-600 dark:text-amber-300"
              : "text-black/30 group-hover:text-black/60 dark:text-white/30 dark:group-hover:text-white/60"
          }
        >
          {busy ? "★" : "☆"}
        </span>
        <span>{name}</span>
        <span className="sr-only">
          {following ? " (following, click to unfollow)" : " (click to follow)"}
        </span>
      </button>
      {state.status === "error" && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-300">
          {state.message}
        </p>
      )}
    </form>
  );
}
