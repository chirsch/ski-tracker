"use client";

import { useActionState } from "react";
import { saveSharing, type FriendState } from "@/app/friends/actions";
import { buttonClass, mutedClass } from "@/components/admin/ui";
import { VISIBILITY_OPTIONS, type Visibility } from "@/lib/social/friends";

const initial: FriendState = { status: "idle" };

/** Who can see your ski days and season stats. */
export function SharingForm({ current }: { current: Visibility }) {
  const [state, action, pending] = useActionState(saveSharing, initial);
  return (
    <form action={action} className="space-y-2">
      <fieldset className="space-y-1">
        <legend className="font-medium">Who can see your season</legend>
        {VISIBILITY_OPTIONS.map((o) => (
          <label key={o.value} className="flex items-baseline gap-2 text-sm">
            <input
              type="radio"
              name="season_visibility"
              value={o.value}
              defaultChecked={o.value === current}
            />
            <span>
              {o.label} <span className={mutedClass}>· {o.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className={`text-sm ${mutedClass}`}>
        Challenges you join show only your score in them, whatever you pick.
      </p>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={buttonClass}>
          Save
        </button>
        <p role="status" className={`text-sm ${mutedClass}`}>
          {state.status === "saved" && state.message}
          {state.status === "error" && (
            <span className="text-red-700 dark:text-red-300">
              {state.message}
            </span>
          )}
        </p>
      </div>
    </form>
  );
}
