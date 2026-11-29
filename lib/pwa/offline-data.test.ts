import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CACHED_AT_HEADER,
  clearOfflineData,
  formatSavedTime,
  PAGES_CACHE,
  savedCopyTime,
} from "./offline-data";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubWorker(answer: (msg: { type: string }) => unknown) {
  const posted: unknown[] = [];
  vi.stubGlobal("navigator", {
    onLine: true,
    serviceWorker: {
      controller: {
        postMessage(msg: { type: string }, [port]: [MessagePort]) {
          posted.push(msg);
          port.postMessage(answer(msg));
        },
      },
    },
  });
  return posted;
}

describe("formatSavedTime", () => {
  const now = new Date(2026, 10, 29, 9, 0);
  it("says today, the weekday, or the date", () => {
    expect(formatSavedTime(new Date(2026, 10, 29, 7, 42), now)).toBe(
      "today 7:42 AM",
    );
    expect(formatSavedTime(new Date(2026, 10, 27, 16, 5), now)).toBe(
      "Fri 4:05 PM",
    );
    expect(formatSavedTime(new Date(2026, 10, 1, 8, 0), now)).toBe(
      "Nov 1, 8:00 AM",
    );
  });
});

describe("savedCopyTime", () => {
  it("uses the worker's answer for this page", async () => {
    const posted = stubWorker(() => ({ cachedAt: "2026-11-29T12:00:00.000Z" }));
    const at = await savedCopyTime("https://ski.example/m/gore");
    expect(at?.toISOString()).toBe("2026-11-29T12:00:00.000Z");
    expect(posted).toEqual([
      { type: "page-status", url: "https://ski.example/m/gore" },
    ]);
  });

  it("is null for a live page", async () => {
    stubWorker(() => ({ cachedAt: null }));
    expect(await savedCopyTime("https://ski.example/")).toBeNull();
  });

  it("reads the saved copy's stamp when offline and the worker forgot", async () => {
    stubWorker(() => ({ cachedAt: null }));
    (navigator as { onLine: boolean }).onLine = false;
    const res = new Response("x", {
      headers: { [CACHED_AT_HEADER]: "2026-11-28T10:00:00.000Z" },
    });
    vi.stubGlobal("caches", {
      open: async (name: string) => {
        expect(name).toBe(PAGES_CACHE);
        return { match: async () => res };
      },
    });
    const at = await savedCopyTime("https://ski.example/");
    expect(at?.toISOString()).toBe("2026-11-28T10:00:00.000Z");
  });

  it("is null without a worker", async () => {
    vi.stubGlobal("navigator", {
      onLine: true,
      serviceWorker: { controller: null },
    });
    expect(await savedCopyTime("https://ski.example/")).toBeNull();
  });
});

describe("clearOfflineData", () => {
  it("deletes the pages cache and tells the worker", async () => {
    const posted = stubWorker(() => ({ ok: true }));
    const deleted: string[] = [];
    vi.stubGlobal("caches", {
      delete: async (name: string) => {
        deleted.push(name);
        return true;
      },
    });
    await clearOfflineData();
    expect(deleted).toEqual([PAGES_CACHE]);
    expect(posted).toEqual([{ type: "clear-offline-data" }]);
  });
});
