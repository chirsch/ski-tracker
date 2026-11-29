"use client";

import { useActionState } from "react";
import { testScrape, type ScrapeState } from "@/app/admin/actions";
import { buttonClass } from "./ui";

/** "Test scrape": a dry run of the ingest function for one mountain. */
export function TestScrape({ slug, name }: { slug: string; name: string }) {
  const [state, action, pending] = useActionState<ScrapeState, FormData>(
    testScrape,
    { status: "idle" },
  );
  return (
    <div className="space-y-2">
      <form action={action}>
        <input type="hidden" name="slug" value={slug} />
        <button
          type="submit"
          disabled={pending}
          className={buttonClass}
          aria-label={`Test scrape ${name}`}
        >
          {pending ? "Scraping…" : "Test scrape"}
        </button>
      </form>
      {state.status === "error" && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {state.message}
        </p>
      )}
      {state.status === "done" && (
        <pre className="max-h-96 overflow-auto rounded-md bg-black/5 p-3 text-xs dark:bg-white/10">
          {JSON.stringify(state.result, null, 2)}
        </pre>
      )}
    </div>
  );
}
