"use client";

import { useActionState } from "react";
import { sendFriendRequest, type FriendState } from "@/app/friends/actions";
import { buttonClass, mutedClass } from "@/components/admin/ui";

const initial: FriendState = { status: "idle" };

/** Sends a friend request to one member. */
export function AddFriendButton({
  userId,
  name,
}: {
  userId: string;
  name: string;
}) {
  const [state, action, pending] = useActionState(sendFriendRequest, initial);
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="user_id" value={userId} />
      {state.status !== "saved" && (
        <button
          type="submit"
          disabled={pending}
          aria-label={`Add ${name} as a friend`}
          className={buttonClass}
        >
          Add friend
        </button>
      )}
      <span role="status" className={`text-sm ${mutedClass}`}>
        {state.status === "saved" && state.message}
        {state.status === "error" && (
          <span className="text-red-700 dark:text-red-300">
            {state.message}
          </span>
        )}
      </span>
    </form>
  );
}
