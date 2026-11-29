/*
 * Ski Tracker service worker.
 *
 * - Build assets (/_next/static, icons) are cached on first use. Their names
 *   are content hashed, so a cached copy never goes stale.
 * - The dashboard (/) and mountain pages (/m/<slug>) are fetched from the
 *   network first. A good copy is kept so the page still opens offline or on a
 *   weak signal, with a note saying how old it is.
 * - Nothing else is cached: no sign-in pages, no /auth routes, no admin pages,
 *   no POSTs (server actions), no RSC fetches and nothing from Supabase or any
 *   other origin. Pages are only kept when they rendered for a signed-in user
 *   (status 200, not redirected), and the cache is cleared when the app sees
 *   the user signed out.
 *
 * Plain JS on purpose: it is served as-is from /public. Tests load it in
 * lib/pwa/sw.test.ts. Keep the cache names in step with lib/pwa/offline-data.ts.
 */

const STATIC_CACHE = "ski-static-v1";
const PAGES_CACHE = "ski-pages-v1";
const CACHED_AT_HEADER = "x-ski-cached-at";
/** How long to wait for the network before showing the saved copy. */
const NETWORK_TIMEOUT_MS = 6000;
/** Saved pages kept at most (the dashboard plus a handful of mountains). */
const MAX_PAGES = 25;

/** Pages that render for a signed-in user, which get the network-first + keep treatment. */
function isOfflinePage(pathname) {
  return pathname === "/" || /^\/m\/[^/]+$/.test(pathname);
}

function isStaticAsset(pathname) {
  return (
    pathname.startsWith("/_next/static/") || pathname.startsWith("/icons/")
  );
}

/** Pages a signed-out visitor lands on. Reaching one means saved pages must go. */
function isSignedOutPage(pathname) {
  return (
    pathname === "/login" ||
    pathname === "/signup" ||
    pathname === "/forgot-password"
  );
}

/** Saved copies served while offline, by client page URL, until that page asks about it. */
const servedFromCache = new Map();

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([STATIC_CACHE, PAGES_CACHE]);
      for (const name of await caches.keys()) {
        if (name.startsWith("ski-") && !keep.has(name))
          await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  const reply = (msg) =>
    event.ports && event.ports[0] && event.ports[0].postMessage(msg);

  if (data.type === "clear-offline-data") {
    servedFromCache.clear();
    event.waitUntil(caches.delete(PAGES_CACHE).then(() => reply({ ok: true })));
    return;
  }

  if (data.type === "page-status") {
    const url = typeof data.url === "string" ? data.url : "";
    const cachedAt = servedFromCache.get(url) || null;
    servedFromCache.delete(url);
    reply({ cachedAt });
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    if (isOfflinePage(url.pathname)) {
      event.respondWith(pageFromNetworkOrCache(event, request));
    } else if (isSignedOutPage(url.pathname)) {
      event.waitUntil(clearPages());
    }
    return;
  }

  if (isStaticAsset(url.pathname)) {
    event.respondWith(staticFromCacheOrNetwork(request));
  }
});

async function staticFromCacheOrNetwork(request) {
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

async function pageFromNetworkOrCache(event, request) {
  const network = fetch(request);

  // Keep a good copy once the whole page has arrived, even if the timeout
  // below already answered with the saved one.
  event.waitUntil(
    network
      .then((response) => savePage(request, response.clone()))
      .catch(() => undefined),
  );

  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), NETWORK_TIMEOUT_MS);
  });

  try {
    const response = await Promise.race([network, timeout]);
    if (response) return response;
  } catch {
    // Offline, or the connection dropped. Fall through to the saved copy.
  } finally {
    clearTimeout(timer);
  }

  const saved = await savedPage(request);
  if (saved) {
    servedFromCache.set(request.url, saved.headers.get(CACHED_AT_HEADER));
    return saved;
  }
  // Nothing saved for this page. Wait for the network after all, or say why
  // the page can't open.
  try {
    return await network;
  } catch {
    return offlineFallback();
  }
}

async function savePage(request, response) {
  // The gate sent this page to /login or /no-access, so the session (or its
  // access) is gone, and saved pages go with it. Navigations don't follow
  // redirects inside the worker, so they show up as "opaqueredirect".
  if (response.type === "opaqueredirect" || response.redirected) {
    await clearPages();
    return;
  }
  if (response.status !== 200 || response.type !== "basic") return;
  const type = response.headers.get("content-type") || "";
  if (!type.includes("text/html")) return;

  const body = await response.blob();
  const headers = new Headers(response.headers);
  headers.set(CACHED_AT_HEADER, new Date().toISOString());
  const cache = await caches.open(PAGES_CACHE);
  await cache.put(
    request.url,
    new Response(body, { status: 200, statusText: "OK", headers }),
  );
  await trimPages(cache);
}

async function savedPage(request) {
  const cache = await caches.open(PAGES_CACHE);
  // An exact match first; otherwise the same page with other filters or sort.
  return (
    (await cache.match(request.url)) ||
    (await cache.match(request.url, { ignoreSearch: true })) ||
    null
  );
}

async function trimPages(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_PAGES; i++) await cache.delete(keys[i]);
}

async function clearPages() {
  servedFromCache.clear();
  await caches.delete(PAGES_CACHE);
}

function offlineFallback() {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#12304f">
<title>Offline · Ski Tracker</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; font-family: system-ui, sans-serif; background: #fff; color: #171717; }
  @media (prefers-color-scheme: dark) { body { background: #0a0a0a; color: #ededed; } }
  main { max-width: 22rem; padding: 1.5rem; text-align: center; }
  h1 { font-size: 1.25rem; margin: 0 0 .5rem; }
  p { margin: 0 0 1rem; opacity: .7; line-height: 1.5; }
  button { font: inherit; padding: .5rem 1rem; border-radius: .375rem; border: 1px solid currentColor; background: none; color: inherit; }
</style>
</head>
<body>
<main>
  <h1>You're offline</h1>
  <p>This page hasn't been saved on this device yet. Open it once with a connection and it will be here next time.</p>
  <button type="button" onclick="location.reload()">Try again</button>
</main>
</body>
</html>`;
  return new Response(html, {
    status: 503,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
