import { describe, expect, it } from "vitest";
import {
  assembleDigest,
  dayLabel,
  digestEmail,
  digestSubject,
  isQuiet,
  mountainLines,
  reportAge,
  type ConditionsRow,
  type DigestRows,
  type ForecastRow,
} from "./digest.ts";
import { buildFor, sendDueDigests, sendTestDigest, type DigestStore, type DueDigest } from "./run.ts";
import type { EmailMessage } from "../notify/messages.ts";

const SITE = "https://ski.example.com";
const TODAY = "2026-12-20"; // a Sunday
const FETCHED = "2026-12-20T11:07:00Z";

function cond(over: Partial<ConditionsRow> = {}): ConditionsRow {
  return {
    mountain_id: 1,
    slug: "whiteface",
    name: "Whiteface",
    timezone: "America/New_York",
    snapshot_id: 100,
    report_updated_at: "2026-12-20T11:40:00Z", // 6:40 AM Eastern
    lifts_open: 9,
    lifts_total: 11,
    trails_open: 74,
    trails_total: 88,
    base_depth_min_in: 18,
    base_depth_max_in: 30,
    new_snow_24h_in: 6,
    new_snow_7d_in: 14,
    surface_primary: "Packed Powder",
    ...over,
  };
}

function fc(over: Partial<ForecastRow> = {}): ForecastRow {
  return {
    mountain_id: 1,
    elevation: "base",
    fetched_at: FETCHED,
    forecast_date: TODAY,
    hi_f: 24,
    lo_f: 12,
    snowfall_in: 2,
    weather_code: 73,
    wind_max_mph: 10,
    ...over,
  };
}

function rows(): DigestRows {
  return {
    conditions: [
      cond(),
      cond({
        mountain_id: 2,
        slug: "gore",
        name: "Gore",
        snapshot_id: 200,
        report_updated_at: "2026-12-19T12:00:00Z",
        lifts_open: 3,
        lifts_total: 14,
        trails_open: 20,
        trails_total: 110,
        new_snow_24h_in: 0,
        new_snow_7d_in: 1,
        base_depth_min_in: 12,
        base_depth_max_in: 12,
        surface_primary: "Machine Groomed",
      }),
    ],
    forecasts: [
      fc(),
      fc({ forecast_date: "2026-12-21", snowfall_in: 5 }),
      fc({ forecast_date: "2026-12-22", snowfall_in: 1 }),
      // An older fetch is ignored.
      fc({ fetched_at: "2026-12-20T10:07:00Z", snowfall_in: 40 }),
      fc({ elevation: "summit", wind_max_mph: 35 }),
      fc({ mountain_id: 2, snowfall_in: 0, hi_f: 30, lo_f: 18, weather_code: 3 }),
    ],
    alerts: [
      { mountain_id: 1, event: "Winter Storm Warning", severity: "Moderate" },
      { mountain_id: 1, event: "Winter Storm Warning", severity: "Moderate" },
    ],
  };
}

describe("assembleDigest", () => {
  it("scores and sorts best first, using the newest fetch and summit wind", () => {
    const ms = assembleDigest(rows(), TODAY);
    expect(ms.map((m) => m.slug)).toEqual(["whiteface", "gore"]);
    const wf = ms[0];
    expect(wf.today).toEqual({ hiF: 24, loF: 12, snowIn: 2, windMph: 35 });
    expect(wf.outlookSnowIn).toBe(8);
    expect(wf.alerts).toEqual(["Winter Storm Warning"]);
    expect(wf.score?.score).toBeGreaterThan(ms[1].score?.score ?? 0);
  });

  it("handles a mountain with no report or forecast", () => {
    const [m] = assembleDigest(
      {
        conditions: [
          cond({ snapshot_id: null, lifts_open: null, trails_open: null, new_snow_24h_in: null }),
        ],
        forecasts: [],
        alerts: [],
      },
      TODAY,
    );
    expect(m.hasReport).toBe(false);
    expect(m.today).toBeNull();
    expect(m.outlookSnowIn).toBeNull();
    expect(mountainLines(m, TODAY)).toEqual(["No resort report yet."]);
  });
});

describe("isQuiet", () => {
  it("is quiet with nothing open and no snow", () => {
    const ms = assembleDigest(
      {
        conditions: [cond({ lifts_open: 0, trails_open: 0, new_snow_24h_in: 0 })],
        forecasts: [fc({ snowfall_in: 0.2 })],
        alerts: [],
      },
      TODAY,
    );
    expect(isQuiet(ms)).toBe(true);
  });
  it("isn't quiet when snow is on the way, even if closed", () => {
    const ms = assembleDigest(
      {
        conditions: [cond({ lifts_open: 0, trails_open: 0, new_snow_24h_in: 0 })],
        forecasts: [fc({ forecast_date: "2026-12-21", snowfall_in: 3 })],
        alerts: [],
      },
      TODAY,
    );
    expect(isQuiet(ms)).toBe(false);
  });
  it("isn't quiet when something is open", () => {
    expect(isQuiet(assembleDigest(rows(), TODAY))).toBe(false);
  });
});

describe("text helpers", () => {
  it("labels days and report ages", () => {
    expect(dayLabel(TODAY)).toBe("Sun Dec 20");
    expect(reportAge("2026-12-20T11:40:00Z", TODAY)).toBe("6:40 AM");
    expect(reportAge("2026-12-19T12:00:00Z", TODAY)).toBe("Sat Dec 19");
    expect(reportAge(null, TODAY)).toBeNull();
  });
  it("summarises the best two in the subject", () => {
    const ms = assembleDigest(rows(), TODAY);
    expect(digestSubject(ms, TODAY)).toMatch(/^Sun Dec 20: Whiteface \w+ \d+, Gore \w+ \d+$/);
  });
});

describe("digestEmail", () => {
  it("matches the snapshot", () => {
    const ms = assembleDigest(rows(), TODAY);
    const m = digestEmail({
      to: "chris@example.com",
      today: TODAY,
      mountains: ms,
      siteUrl: `${SITE}/`,
      unsubscribeToken: "11111111-2222-3333-4444-555555555555",
    });
    expect(m.unsubscribeUrl).toBe(
      `${SITE}/unsubscribe/digest?token=11111111-2222-3333-4444-555555555555`,
    );
    expect(m.subject).toMatchSnapshot("subject");
    expect(m.text).toMatchSnapshot("text");
    expect(m.html).toMatchSnapshot("html");
  });

  it("escapes HTML and says how to pick mountains when there are none", () => {
    const m = digestEmail({
      to: "a@example.com",
      today: TODAY,
      mountains: [],
      siteUrl: SITE,
      unsubscribeToken: null,
    });
    expect(m.text).toContain("You don't follow any mountains yet");
    expect(m.unsubscribeUrl).toBeNull();
    expect(m.html).not.toContain("Stop these emails");

    const [x] = assembleDigest(
      { conditions: [cond({ name: "<b>Evil</b>" })], forecasts: [], alerts: [] },
      TODAY,
    );
    const e = digestEmail({ to: "a@example.com", today: TODAY, mountains: [x], siteUrl: SITE, unsubscribeToken: null });
    expect(e.html).not.toContain("<b>Evil");
    expect(e.html).toContain("&lt;b&gt;Evil");
  });
});

function due(over: Partial<DueDigest> = {}): DueDigest {
  return {
    user_id: "u1",
    email: "chris@example.com",
    mountain_ids: [1, 2],
    skip_quiet: true,
    unsubscribe_token: "11111111-2222-3333-4444-555555555555",
    local_date: TODAY,
    ...over,
  };
}

function fakeStore(claimed: DueDigest[], data: DigestRows = rows()) {
  const released: string[] = [];
  const loads: number[][] = [];
  const store: DigestStore = {
    claim: async () => claimed,
    release: async (u, d) => {
      released.push(`${u}|${d}`);
    },
    forUser: async (u) => claimed.find((c) => c.user_id === u) ?? null,
    unsubscribe: async () => true,
    load: async (ids) => {
      loads.push(ids);
      return data;
    },
  };
  return { store, released, loads };
}

describe("buildFor", () => {
  it("keeps only the member's mountains", () => {
    const m = buildFor(due({ mountain_ids: [2] }), rows(), SITE);
    expect(m?.text).toContain("Gore");
    expect(m?.text).not.toContain("Whiteface");
  });
  it("skips a quiet day only when the member asked to", () => {
    const quiet: DigestRows = {
      conditions: [cond({ lifts_open: 0, trails_open: 0, new_snow_24h_in: 0 })],
      forecasts: [],
      alerts: [],
    };
    expect(buildFor(due({ mountain_ids: [1] }), quiet, SITE)).toBeNull();
    expect(buildFor(due({ mountain_ids: [1], skip_quiet: false }), quiet, SITE)).not.toBeNull();
    expect(buildFor(due({ mountain_ids: [1] }), quiet, SITE, { ignoreQuiet: true })).not.toBeNull();
  });
});

describe("sendDueDigests", () => {
  it("sends to each due member, loading the data once", async () => {
    const sent: EmailMessage[] = [];
    const { store, loads } = fakeStore([due(), due({ user_id: "u2", email: "b@example.com", mountain_ids: [2, 3] })]);
    const summary = await sendDueDigests(store, async (m) => void sent.push(m), SITE);
    expect(summary).toEqual({ claimed: 2, sent: 2, quiet: 0, failed: 0 });
    expect(loads).toEqual([[1, 2, 3]]);
    expect(sent.map((m) => m.to)).toEqual(["chris@example.com", "b@example.com"]);
  });

  it("releases a failed send so the next run retries", async () => {
    const { store, released } = fakeStore([due()]);
    const summary = await sendDueDigests(
      store,
      async () => {
        throw new Error("Resend 500");
      },
      SITE,
    );
    expect(summary.failed).toBe(1);
    expect(released).toEqual([`u1|${TODAY}`]);
  });

  it("does nothing when nobody is due", async () => {
    const { store, loads } = fakeStore([]);
    expect(await sendDueDigests(store, async () => {}, SITE)).toEqual({
      claimed: 0,
      sent: 0,
      quiet: 0,
      failed: 0,
    });
    expect(loads).toEqual([]);
  });
});

describe("sendTestDigest", () => {
  it("sends even on a quiet day", async () => {
    const sent: EmailMessage[] = [];
    const { store } = fakeStore([due()], { conditions: [], forecasts: [], alerts: [] });
    expect(await sendTestDigest(store, async (m) => void sent.push(m), SITE, "u1")).toEqual({ ok: true });
    expect(sent).toHaveLength(1);
  });
  it("refuses non-members", async () => {
    const { store } = fakeStore([]);
    expect(await sendTestDigest(store, async () => {}, SITE, "nobody")).toEqual({
      ok: false,
      error: "ski members only",
    });
  });
});
