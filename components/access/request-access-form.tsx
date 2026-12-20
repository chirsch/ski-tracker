"use client";

import { useActionState } from "react";
import { requestAccess, type RequestState } from "@/app/no-access/actions";
import { NAME_MAX, NOTE_MAX } from "@/lib/access/request";

const inputClass =
  "w-full rounded-md border border-black/20 bg-transparent px-3 py-2 dark:border-white/20";

export function RequestAccessForm({
  defaults,
}: {
  defaults?: { name: string; note: string | null };
}) {
  const [state, action, pending] = useActionState<RequestState, FormData>(
    requestAccess,
    { status: "idle" },
  );
  if (state.status === "done") {
    return (
      <p role="status" className="rounded-md bg-black/5 p-4 dark:bg-white/10">
        Request sent. Chris will see it on the admin page. Once it&apos;s
        approved, reload this page to get in.
      </p>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <label className="block space-y-1">
        <span className="text-sm font-medium">Your name</span>
        <input
          name="name"
          autoComplete="name"
          required
          maxLength={NAME_MAX}
          defaultValue={defaults?.name}
          className={inputClass}
        />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-medium">
          How do you know Chris? (optional)
        </span>
        <textarea
          name="note"
          rows={3}
          maxLength={NOTE_MAX}
          defaultValue={defaults?.note ?? ""}
          className={inputClass}
        />
      </label>
      {state.status === "error" && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {state.message}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50 dark:bg-white dark:text-black"
      >
        {pending ? "Sending…" : defaults ? "Update request" : "Request access"}
      </button>
    </form>
  );
}
