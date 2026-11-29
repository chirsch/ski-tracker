"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { sendMagicLink, type LoginState } from "./actions";

const LINK_ERRORS: Record<string, string> = {
  link: "That sign-in link is invalid or has expired. Request a new one.",
};

export function LoginForm() {
  const params = useSearchParams();
  const [state, action, pending] = useActionState<LoginState, FormData>(
    sendMagicLink,
    {
      status: "idle",
    },
  );
  const linkError = LINK_ERRORS[params.get("error") ?? ""];

  if (state.status === "sent") {
    return (
      <p role="status" className="rounded-md bg-black/5 p-4 dark:bg-white/10">
        Check <strong>{state.email}</strong> for a sign-in link. You can close
        this tab.
      </p>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={params.get("next") ?? ""} />
      <label className="block space-y-1">
        <span className="text-sm font-medium">Email</span>
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          className="w-full rounded-md border border-black/20 bg-transparent px-3 py-2 dark:border-white/20"
        />
      </label>
      {(state.status === "error" || linkError) && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {state.status === "error" ? state.message : linkError}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50 dark:bg-white dark:text-black"
      >
        {pending ? "Sending…" : "Email me a sign-in link"}
      </button>
    </form>
  );
}
