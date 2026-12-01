"use client";

import { useActionState } from "react";
import { saveDisplayName, type NameState } from "@/app/ski-days/actions";
import { buttonClass, inputClass, mutedClass } from "@/components/admin/ui";
import { NAME_MAX } from "@/lib/ski-days/friends";

const initial: NameState = { status: "idle" };

/** The name friends see for you on their season page. Blank clears it. */
export function DisplayNameForm({ current }: { current: string | null }) {
  const [state, action, pending] = useActionState(saveDisplayName, initial);
  return (
    <form action={action} className="space-y-1">
      <label htmlFor="display-name" className="text-sm">
        Your name for friends
      </label>
      <div className="flex max-w-sm gap-2">
        <input
          id="display-name"
          name="display_name"
          defaultValue={current ?? ""}
          maxLength={NAME_MAX}
          placeholder="Friends see you as Friend"
          autoComplete="nickname"
          className={`${inputClass} min-w-0`}
        />
        <button type="submit" disabled={pending} className={buttonClass}>
          Save
        </button>
      </div>
      <p role="status" className={`text-sm ${mutedClass}`}>
        {state.status === "saved" && "Saved."}
        {state.status === "error" && (
          <span className="text-red-700 dark:text-red-300">
            {state.message}
          </span>
        )}
      </p>
    </form>
  );
}
