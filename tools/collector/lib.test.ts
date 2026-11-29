import { describe, expect, it } from "vitest";
import { isChallenge, logLine, parseEnv, pushBody, readConfig } from "./lib.ts";

describe("collector helpers", () => {
  it("parses .env files", () => {
    expect(
      parseEnv(
        '# c\nSKI_INGEST_URL="https://x.supabase.co/functions/v1/ingest"\r\nA=b=c\n\nbad\n',
      ),
    ).toEqual({
      SKI_INGEST_URL: "https://x.supabase.co/functions/v1/ingest",
      A: "b=c",
    });
  });

  it("validates the config", () => {
    const ok = {
      SKI_INGEST_URL: "https://x.supabase.co/functions/v1/ingest",
      SKI_INGEST_SECRET: "s".repeat(32),
    };
    expect(readConfig(ok)).toEqual({
      ingestUrl: ok.SKI_INGEST_URL,
      secret: ok.SKI_INGEST_SECRET,
      browser: "chromium",
      gapSeconds: 10,
    });
    expect(
      readConfig({ ...ok, SKI_BROWSER: "msedge", SKI_GAP_SECONDS: "3" }),
    ).toMatchObject({ browser: "msedge", gapSeconds: 3 });
    expect(() =>
      readConfig({ ...ok, SKI_INGEST_URL: "http://x/ingest" }),
    ).toThrow(/SKI_INGEST_URL/);
    expect(() => readConfig({ ...ok, SKI_INGEST_SECRET: "" })).toThrow(
      /SECRET/,
    );
  });

  it("recognises a bot check", () => {
    expect(isChallenge("Just a moment...", "")).toBe(true);
    expect(isChallenge("", "<html><head><title>Just a moment...</title>")).toBe(
      true,
    );
    expect(
      isChallenge(
        "x",
        '<script src="https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/b"></script>',
      ),
    ).toBe(true);
    expect(
      isChallenge(
        "Snow Report | Belleayre Mountain",
        "<html><title>Snow Report</title>Lifts",
      ),
    ).toBe(false);
  });

  it("builds push bodies and log lines", () => {
    expect(pushBody("gore", { html: "<html>", status: 200 })).toEqual({
      task: "push",
      slug: "gore",
      html: "<html>",
      http_status: 200,
    });
    expect(
      pushBody("gore", { status: 403, error: "challenge: Just a moment..." }),
    ).toEqual({
      task: "push",
      slug: "gore",
      http_status: 403,
      error: "challenge: Just a moment...",
    });
    expect(
      logLine(new Date("2026-11-29T07:05:12.345Z"), "gore", "ok 200"),
    ).toBe("2026-11-29T07:05:12Z gore ok 200");
  });
});
