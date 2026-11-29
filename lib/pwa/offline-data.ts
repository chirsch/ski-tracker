/**
 * Browser side of the service worker in public/sw.js. Keep the names here in
 * step with that file (lib/pwa/sw.test.ts checks).
 */

export const PAGES_CACHE = "ski-pages-v1";
export const CACHED_AT_HEADER = "x-ski-cached-at";
export const SERVICE_WORKER_URL = "/sw.js";

/** Asks the worker something and waits briefly for its answer. */
function ask<T>(message: object, timeoutMs = 1500): Promise<T | null> {
  const controller =
    typeof navigator !== "undefined"
      ? navigator.serviceWorker?.controller
      : null;
  if (!controller) return Promise.resolve(null);
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), timeoutMs);
    channel.port1.onmessage = (event: MessageEvent<T>) => {
      clearTimeout(timer);
      resolve(event.data);
    };
    controller.postMessage(message, [channel.port2]);
  });
}

/**
 * Deletes the saved dashboard and mountain pages. Called on sign-out and on the
 * sign-in pages, so the next person on this device never sees them.
 */
export async function clearOfflineData(): Promise<void> {
  await Promise.all([
    typeof caches !== "undefined"
      ? caches.delete(PAGES_CACHE).catch(() => false)
      : Promise.resolve(false),
    ask({ type: "clear-offline-data" }),
  ]);
}

/**
 * When the current page is a saved copy (offline or a weak signal), returns
 * the time it was saved. Returns null for a page that came from the network.
 */
export async function savedCopyTime(href: string): Promise<Date | null> {
  const status = await ask<{ cachedAt: string | null }>({
    type: "page-status",
    url: href,
  });
  if (status?.cachedAt) return parseDate(status.cachedAt);

  // The worker may have restarted and forgotten. If the browser says it is
  // offline, this page can only have come from the saved copy.
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return savedTimeFromCache(href);
  }
  return null;
}

async function savedTimeFromCache(href: string): Promise<Date | null> {
  if (typeof caches === "undefined") return null;
  try {
    const cache = await caches.open(PAGES_CACHE);
    const hit =
      (await cache.match(href)) ??
      (await cache.match(href, { ignoreSearch: true }));
    return parseDate(hit?.headers.get(CACHED_AT_HEADER) ?? null);
  } catch {
    return null;
  }
}

function parseDate(value: string | null): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "Sun 7:42 AM", or "Nov 27, 7:42 AM" when it isn't from the last week. */
export function formatSavedTime(saved: Date, now: Date = new Date()): string {
  const ageMs = now.getTime() - saved.getTime();
  const time = saved
    .toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    })
    .replace(/\u202f/g, " ");
  if (ageMs < 0 || ageMs > 6 * 24 * 60 * 60 * 1000) {
    const day = saved.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
    return `${day}, ${time}`;
  }
  if (saved.toDateString() === now.toDateString()) return `today ${time}`;
  const weekday = saved.toLocaleDateString("en-US", { weekday: "short" });
  return `${weekday} ${time}`;
}
