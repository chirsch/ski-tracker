"use client";

import { useEffect, useState } from "react";
import {
  formatSavedTime,
  savedCopyTime,
  SERVICE_WORKER_URL,
} from "@/lib/pwa/offline-data";

/**
 * Registers the service worker and shows a note when the page on screen is a
 * saved copy, or when the connection drops while it is open.
 */
export function Pwa() {
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    // In dev the worker would cache unhashed chunks and get in the way.
    if (process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker
      .register(SERVICE_WORKER_URL, { scope: "/" })
      .catch((err: unknown) => console.error("Service worker failed:", err));
  }, []);

  useEffect(() => {
    let cancelled = false;
    savedCopyTime(window.location.href).then((at) => {
      if (!cancelled && at) setSavedAt(at);
    });
    const loadedAt = new Date();
    const goOffline = () => {
      setOffline(true);
      setSavedAt((prev) => prev ?? loadedAt);
    };
    const goOnline = () => setOffline(false);
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      cancelled = true;
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  if (!savedAt) return null;
  return (
    <OfflineNote
      savedAt={savedAt}
      offline={offline || navigator.onLine === false}
    />
  );
}

export function OfflineNote({
  savedAt,
  offline,
  now,
}: {
  savedAt: Date;
  offline: boolean;
  now?: Date;
}) {
  const when = formatSavedTime(savedAt, now);
  return (
    <div
      role="status"
      className="border-b border-amber-300 bg-amber-50 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-100"
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-2">
        <p>
          {offline ? "Offline" : "Weak connection"}, showing data from{" "}
          <time dateTime={savedAt.toISOString()}>{when}</time>.
        </p>
        {!offline && (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-md border border-amber-400 px-2 py-0.5 hover:bg-amber-100 dark:border-amber-700 dark:hover:bg-amber-900"
          >
            Reload
          </button>
        )}
      </div>
    </div>
  );
}
