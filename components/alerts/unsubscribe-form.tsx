"use client";

import Link from "next/link";
import { useActionState } from "react";
import { unsubscribe, type UnsubscribeState } from "@/app/unsubscribe/actions";
import { mutedClass, primaryButtonClass } from "@/components/admin/ui";

export function UnsubscribeForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<UnsubscribeState, FormData>(
    unsubscribe,
    {
      status: "idle",
    },
  );
  if (state.status === "done") {
    return (
      <p role="status">
        Done. You won&apos;t get snow alert{" "}
        {state.channel === "telegram" ? "messages on Telegram" : "emails"} any
        more. You can turn them back on from{" "}
        <Link href="/alerts" className="underline">
          Alerts
        </Link>
        .
      </p>
    );
  }
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <p className={mutedClass}>
        Press the button to stop getting snow alerts by email.
      </p>
      <button type="submit" disabled={pending} className={primaryButtonClass}>
        {pending ? "Unsubscribing…" : "Unsubscribe"}
      </button>
      {state.status === "error" && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {state.message}
        </p>
      )}
    </form>
  );
}
