"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import type { FormState } from "@/lib/auth/actions";

type Field = {
  name: string;
  label: string;
  type: "email" | "password";
  autoComplete: string;
  minLength?: number;
};

const URL_ERRORS: Record<string, string> = {
  link: "That link is invalid or has expired. Try again.",
};

const inputClass =
  "w-full rounded-md border border-black/20 bg-transparent px-3 py-2 dark:border-white/20";

/** A small form for the sign-in pages. Carries `?next=` through as a hidden field. */
export function AuthForm({
  action,
  fields,
  submitLabel,
  pendingLabel,
  footer,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  fields: Field[];
  submitLabel: string;
  pendingLabel: string;
  footer?: ReactNode;
}) {
  const params = useSearchParams();
  const [state, formAction, pending] = useActionState(action, {
    status: "idle",
  });
  const urlError = URL_ERRORS[params.get("error") ?? ""];
  const error =
    state.status === "error"
      ? state.message
      : state.status === "idle"
        ? urlError
        : null;

  if (state.status === "done") {
    return (
      <p role="status" className="rounded-md bg-black/5 p-4 dark:bg-white/10">
        {state.message}
      </p>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="next" value={params.get("next") ?? ""} />
      {fields.map((f) => (
        <label key={f.name} className="block space-y-1">
          <span className="text-sm font-medium">{f.label}</span>
          <input
            name={f.name}
            type={f.type}
            autoComplete={f.autoComplete}
            minLength={f.minLength}
            required
            className={inputClass}
          />
        </label>
      ))}
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50 dark:bg-white dark:text-black"
      >
        {pending ? pendingLabel : submitLabel}
      </button>
      {footer}
    </form>
  );
}

/** A link to another sign-in page that keeps `?next=`. */
export function AuthLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  const next = useSearchParams().get("next");
  const to = next ? `${href}?next=${encodeURIComponent(next)}` : href;
  return (
    <Link href={to} className="underline underline-offset-2">
      {children}
    </Link>
  );
}
