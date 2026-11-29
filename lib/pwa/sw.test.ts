import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CACHED_AT_HEADER, PAGES_CACHE } from "./offline-data";

const SOURCE = readFileSync(
  fileURLToPath(new URL("../../public/sw.js", import.meta.url)),
  "utf8",
);
const ORIGIN = "https://ski.example";

/** Just enough of the Cache API for the worker. */
class FakeCache {
  entries = new Map<string, Response>();
  private key(req: RequestInfo | URL, ignoreSearch = false) {
    const url = new URL(
      typeof req === "string" ? req : "url" in req ? req.url : req.href,
    );
    if (ignoreSearch) url.search = "";
    return url.href;
  }
  async match(req: RequestInfo | URL, opts?: { ignoreSearch?: boolean }) {
    if (opts?.ignoreSearch) {
      const want = this.key(req, true);
      for (const [k, v] of this.entries) {
        const u = new URL(k);
        u.search = "";
        if (u.href === want) return v.clone();
      }
      return undefined;
    }
    return this.entries.get(this.key(req))?.clone();
  }
  async put(req: RequestInfo | URL, res: Response) {
    this.entries.set(this.key(req), res);
  }
  async keys() {
    return [...this.entries.keys()].map((k) => new Request(k));
  }
  async delete(req: RequestInfo | URL) {
    return this.entries.delete(this.key(req));
  }
}

class FakeCaches {
  stores = new Map<string, FakeCache>();
  async open(name: string) {
    if (!this.stores.has(name)) this.stores.set(name, new FakeCache());
    return this.stores.get(name)!;
  }
  async delete(name: string) {
    return this.stores.delete(name);
  }
  async keys() {
    return [...this.stores.keys()];
  }
}

type Listener = (event: unknown) => void;

function loadWorker(fetchImpl: (req: Request) => Promise<Response>) {
  const listeners: Record<string, Listener> = {};
  const caches = new FakeCaches();
  const self = {
    location: new URL(`${ORIGIN}/sw.js`),
    addEventListener: (type: string, fn: Listener) => (listeners[type] = fn),
    skipWaiting: () => Promise.resolve(),
    clients: { claim: () => Promise.resolve() },
  };
  vm.runInNewContext(SOURCE, {
    self,
    caches,
    fetch: fetchImpl,
    Response,
    Request,
    Headers,
    URL,
    Map,
    Set,
    Promise,
    Date,
    setTimeout,
    clearTimeout,
  });

  /** Fires a fetch event; resolves with what the worker answered (or null) once its background work is done. */
  async function dispatchFetch(
    url: string,
    init: { mode?: RequestMode; method?: string } = {},
  ): Promise<Response | null> {
    const request = new Request(`${ORIGIN}${url}`, { method: init.method });
    Object.defineProperty(request, "mode", { value: init.mode ?? "navigate" });
    let responded: Promise<Response> | null = null;
    const pending: Promise<unknown>[] = [];
    listeners.fetch({
      request,
      respondWith: (p: Promise<Response>) => (responded = p),
      waitUntil: (p: Promise<unknown>) => pending.push(p),
    });
    const response = responded ? await responded : null;
    await Promise.all(pending);
    return response;
  }

  async function message(data: unknown): Promise<unknown> {
    const pending: Promise<unknown>[] = [];
    let reply: unknown;
    listeners.message({
      data,
      ports: [{ postMessage: (m: unknown) => (reply = m) }],
      waitUntil: (p: Promise<unknown>) => pending.push(p),
    });
    await Promise.all(pending);
    return reply;
  }

  return { caches, dispatchFetch, message };
}

/** Node's Response is always type "default"; give it (and its clones) the type a browser would. */
function withType(res: Response, type: ResponseType): Response {
  const clone = res.clone.bind(res);
  Object.defineProperty(res, "type", { value: type });
  Object.defineProperty(res, "clone", { value: () => withType(clone(), type) });
  return res;
}

function html(body: string, init: ResponseInit = {}) {
  return withType(
    new Response(`<html>${body}</html>`, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
      ...init,
    }),
    "basic",
  );
}

function redirectResponse() {
  return withType(new Response(null, { status: 200 }), "opaqueredirect");
}

const offline = () => Promise.reject(new TypeError("Failed to fetch"));

describe("service worker", () => {
  let online: boolean;
  let serve: (req: Request) => Response;
  let worker: ReturnType<typeof loadWorker>;

  beforeEach(() => {
    online = true;
    serve = () => html("dashboard");
    worker = loadWorker((req) =>
      online ? Promise.resolve(serve(req)) : offline(),
    );
  });

  async function savedUrls() {
    const cache = worker.caches.stores.get(PAGES_CACHE);
    return cache ? [...cache.entries.keys()] : [];
  }

  it("keeps the dashboard and mountain pages, stamped with the time", async () => {
    await worker.dispatchFetch("/");
    await worker.dispatchFetch("/m/gore?range=30d");
    expect(await savedUrls()).toEqual([
      `${ORIGIN}/`,
      `${ORIGIN}/m/gore?range=30d`,
    ]);
    const saved = await worker.caches.stores
      .get(PAGES_CACHE)!
      .match(`${ORIGIN}/`);
    expect(saved!.headers.get(CACHED_AT_HEADER)).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  it("serves the saved copy offline and tells that page when it was saved", async () => {
    await worker.dispatchFetch("/m/gore");
    online = false;
    const res = await worker.dispatchFetch("/m/gore");
    expect(await res!.text()).toBe("<html>dashboard</html>");

    const status = (await worker.message({
      type: "page-status",
      url: `${ORIGIN}/m/gore`,
    })) as { cachedAt: string | null };
    expect(status.cachedAt).toBe(res!.headers.get(CACHED_AT_HEADER));
    // Asked once; a later live load isn't reported as saved.
    expect(
      await worker.message({ type: "page-status", url: `${ORIGIN}/m/gore` }),
    ).toEqual({
      cachedAt: null,
    });
  });

  it("falls back to the same page with other query params", async () => {
    await worker.dispatchFetch("/?sort=snow");
    online = false;
    const res = await worker.dispatchFetch("/?sort=name");
    expect(res!.status).toBe(200);
  });

  it("answers with an offline page when nothing is saved", async () => {
    online = false;
    const res = await worker.dispatchFetch("/m/whiteface");
    expect(res!.status).toBe(503);
    expect(await res!.text()).toContain("You're offline");
  });

  it("uses the live page when online and reports no saved copy", async () => {
    await worker.dispatchFetch("/");
    serve = () => html("fresh");
    const res = await worker.dispatchFetch("/");
    expect(await res!.text()).toBe("<html>fresh</html>");
    expect(
      await worker.message({ type: "page-status", url: `${ORIGIN}/` }),
    ).toEqual({
      cachedAt: null,
    });
  });

  it("never touches sign-in, auth, admin or other pages", async () => {
    for (const path of [
      "/login",
      "/signup",
      "/auth/callback?code=x",
      "/admin",
      "/follows",
      "/no-access",
    ]) {
      expect(await worker.dispatchFetch(path)).toBeNull();
    }
    expect(await savedUrls()).toEqual([]);
  });

  it("ignores POSTs (server actions) and non-navigation fetches of pages", async () => {
    expect(await worker.dispatchFetch("/", { method: "POST" })).toBeNull();
    expect(await worker.dispatchFetch("/m/gore", { mode: "cors" })).toBeNull();
    expect(await savedUrls()).toEqual([]);
  });

  it("doesn't keep error pages or non-HTML", async () => {
    serve = () => html("oops", { status: 500 });
    await worker.dispatchFetch("/");
    serve = () =>
      withType(
        new Response("{}", { headers: { "content-type": "application/json" } }),
        "basic",
      );
    await worker.dispatchFetch("/m/gore");
    expect(await savedUrls()).toEqual([]);
  });

  it("clears saved pages when the gate redirects (signed out)", async () => {
    await worker.dispatchFetch("/");
    await worker.dispatchFetch("/m/gore");
    serve = () => redirectResponse();
    await worker.dispatchFetch("/");
    expect(await savedUrls()).toEqual([]);
  });

  it("clears saved pages on a visit to the sign-in page", async () => {
    await worker.dispatchFetch("/");
    await worker.dispatchFetch("/login");
    expect(await savedUrls()).toEqual([]);
  });

  it("clears saved pages when asked", async () => {
    await worker.dispatchFetch("/");
    expect(await worker.message({ type: "clear-offline-data" })).toEqual({
      ok: true,
    });
    expect(await savedUrls()).toEqual([]);
  });

  it("caches hashed build assets and serves them offline", async () => {
    serve = () => {
      const r = new Response("js", {
        headers: { "content-type": "text/javascript" },
      });
      return r;
    };
    await worker.dispatchFetch("/_next/static/chunks/app.js", {
      mode: "no-cors",
    });
    online = false;
    const res = await worker.dispatchFetch("/_next/static/chunks/app.js", {
      mode: "no-cors",
    });
    expect(await res!.text()).toBe("js");
  });

  it("shows the saved copy when the network is too slow", async () => {
    vi.useFakeTimers();
    try {
      let release!: (r: Response) => void;
      worker = loadWorker(() => new Promise((r) => (release = r)));
      // Same saved copy in the new worker's caches.
      const saved = await (await loadAndSave()).match(`${ORIGIN}/`);
      (await worker.caches.open(PAGES_CACHE)).put(`${ORIGIN}/`, saved!);

      const pending = worker.dispatchFetch("/");
      await vi.advanceTimersByTimeAsync(6000);
      release(html("late"));
      const res = await pending;
      expect(await res!.text()).toBe("<html>dashboard</html>");
      // The late page still replaces the saved copy.
      const now = await worker.caches.stores
        .get(PAGES_CACHE)!
        .match(`${ORIGIN}/`);
      expect(await now!.text()).toBe("<html>late</html>");
    } finally {
      vi.useRealTimers();
    }

    async function loadAndSave() {
      const w = loadWorker(() => Promise.resolve(html("dashboard")));
      await w.dispatchFetch("/");
      return w.caches.stores.get(PAGES_CACHE)!;
    }
  });
});

describe("cache names", () => {
  it("match lib/pwa/offline-data.ts", () => {
    expect(SOURCE).toContain(`const PAGES_CACHE = "${PAGES_CACHE}";`);
    expect(SOURCE).toContain(`const CACHED_AT_HEADER = "${CACHED_AT_HEADER}";`);
  });
});
