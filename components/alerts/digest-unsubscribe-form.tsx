"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  unsubscribeDigest,
  type DigestUnsubscribeState,
} from "@/app/unsubscribe/digest/actions";
import { mutedClass, primaryButtonClass } from "@/components/admin/ui";

export function DigestUnsubscribeForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<
    DigestUnsubscribeState,
    FormData
  >(unsubscribeDigest, { status: "idle" });
  if (state.status === "done") {
    return (
      <p role="status">
        Done. The morning digest is off. Snow alerts, if you get them, are
        separate. You can turn the digest back on from{" "}
        <Link href="/alerts#digest" className="underline">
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
        Press the button to stop getting the morning digest email.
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
