import { describe, expect, it } from "vitest";
import { buildBatches, dateSpan, headline, type ClaimedDelivery } from "./messages.ts";
import {
  handleTelegramUpdate,
  resendSender,
  sameSecret,
  sendDue,
  sendTest,
  telegramSender,
  webhookSecret,
  type Senders,
  type Store,
} from "./notify.ts";

const SITE = "https://ski.example.com";

function row(over: Partial<ClaimedDelivery> = {}): ClaimedDelivery {
  return {
    id: 1,
    user_id: "u1",
    channel_kind: "email",
    target: "chris@example.com",
    unsubscribe_token: "11111111-2222-3333-4444-555555555555",
    reason: "new",
    total_in: 9,
    event_kind: "storm",
    start_date: "2026-12-02",
    end_date: "2026-12-03",
    details: [
      { date: "2026-12-02", in: 4 },
      { date: "2026-12-03", in: 5 },
    ],
    mountain_slug: "whiteface",
    mountain_name: "Whiteface",
    ...over,
  };
}

function fakeStore(rows: ClaimedDelivery[] = []) {
  const log: string[] = [];
  const store: Store = {
    claim: async () => rows,
    finish: async (ids, ok, error) => void log.push(`finish ${ids.join(",")} ${ok}${error ? ` ${error}` : ""}`),
    skip: async (ids, reason) => void log.push(`skip ${ids.join(",")} ${reason}`),
    linkTelegram: async (token) => (token === "good" ? "linked" : token === "old" ? "expired" : "unknown"),
    disableTelegram: async (chatId) => (chatId === "42" ? 1 : 0),
    unsubscribe: async () => "email",
    channelsFor: async () => [
      { kind: "email", target: null, unsubscribe_token: "t1" },
      { kind: "telegram", target: "42", unsubscribe_token: "t2" },
    ],
  };
  return { store, log };
}

describe("messages", () => {
  it("formats date spans without time-zone drift", () => {
    expect(dateSpan("2026-12-02", "2026-12-02")).toBe("Wed Dec 2");
    expect(dateSpan("2026-12-31", "2027-01-01")).toBe("Thu Dec 31 to Fri Jan 1");
  });

  it("writes storm, upgrade and powder headlines", () => {
    expect(headline(row())).toBe('Whiteface: 9" forecast Wed Dec 2 to Thu Dec 3');
    expect(headline(row({ reason: "upgrade", total_in: 13.25 }))).toBe(
      'Whiteface: storm forecast grew to 13.3", Wed Dec 2 to Thu Dec 3',
    );
    expect(
      headline(row({ event_kind: "powder", total_in: 6, details: { lifts_open: 5, lifts_total: 11 } })),
    ).toBe('Whiteface: 6" of new snow in the past 24 hours');
  });

  it("groups one recipient's alerts into one email with links", () => {
    const batches = buildBatches(
      [
        row({ id: 1 }),
        row({ id: 2, mountain_slug: "gore", mountain_name: "Gore", total_in: 7 }),
        row({ id: 3, event_kind: "powder", details: { lifts_open: 5, lifts_total: 11 }, total_in: 6 }),
      ],
      `${SITE}/`,
    );
    expect(batches).toHaveLength(1);
    const [b] = batches;
    expect([...b.ids].sort()).toEqual([1, 2, 3]);
    if (b.message?.kind !== "email") throw new Error("expected email");
    expect(b.message.to).toBe("chris@example.com");
    expect(b.message.subject).toBe("Snow alerts: Gore, Whiteface");
    // Storms first (by mountain), then powder.
    expect(b.message.text.indexOf('Gore: 7"')).toBeLessThan(b.message.text.indexOf('Whiteface: 9"'));
    expect(b.message.text.indexOf('Whiteface: 9"')).toBeLessThan(b.message.text.indexOf("new snow"));
    expect(b.message.text).toContain('Wed 4", Thu 5" at the summit');
    expect(b.message.text).toContain("5 of 11 lifts open");
    expect(b.message.text).toContain(`${SITE}/m/whiteface`);
    expect(b.message.unsubscribeUrl).toBe(`${SITE}/unsubscribe?token=11111111-2222-3333-4444-555555555555`);
    expect(b.message.html).toContain(`href="${SITE}/m/gore"`);
  });

  it("keeps channels and users apart, and shows only the newest total of a storm", () => {
    const batches = buildBatches(
      [
        row({ id: 1 }),
        row({ id: 2, reason: "upgrade", total_in: 13 }),
        row({ id: 3, channel_kind: "telegram", target: "42" }),
        row({ id: 4, user_id: "u2", target: "friend@example.com" }),
      ],
      SITE,
    );
    expect(batches.map((b) => b.ids)).toEqual([[1, 2], [3], [4]]);
    const email = batches[0].message;
    if (email?.kind !== "email") throw new Error("expected email");
    expect(email.subject).toBe('Snow alert: Whiteface, 13" Wed Dec 2 to Thu Dec 3');
    expect(email.text).not.toContain('9" forecast');
    // First heard of in this email, so it is news, not "grew".
    expect(email.text).not.toContain("grew");
    const tg = batches[1].message;
    if (tg?.kind !== "telegram") throw new Error("expected telegram");
    expect(tg.chatId).toBe("42");
    expect(tg.text).toContain("/stop");
    expect(tg.parseMode).toBe("HTML");
    expect(tg.text).toContain(`<a href="${SITE}/m/whiteface">Open Whiteface</a>`);
    expect(tg.text).toContain(`<a href="${SITE}/alerts">Change alerts</a>`);
  });

  it("says a storm grew only when the user already heard about it", () => {
    const [b] = buildBatches([row({ id: 2, reason: "upgrade", total_in: 14 })], SITE);
    if (b.message?.kind !== "email") throw new Error("expected email");
    expect(b.message.subject).toBe('Bigger storm: Whiteface, 14" Wed Dec 2 to Thu Dec 3');
    expect(b.message.text).toContain('Whiteface: storm forecast grew to 14", Wed Dec 2 to Thu Dec 3');
  });

  it("escapes names in Telegram HTML", () => {
    const [b] = buildBatches([row({ channel_kind: "telegram", target: "42", mountain_name: "A<B & C" })], SITE);
    if (b.message?.kind !== "telegram") throw new Error("expected telegram");
    expect(b.message.text).toContain("A&lt;B &amp; C");
    expect(b.message.text).not.toContain("A<B");
  });

  it("drops a single trail change line that repeats the headline", () => {
    const one = buildBatches(
      [row({ event_kind: "trail_status", details: { headline: "Gore: Tahawus is now open", lines: ["Tahawus: closed → open"] } })],
      SITE,
    )[0].message;
    const two = buildBatches(
      [
        row({
          event_kind: "trail_status",
          details: { headline: "Gore: 2 trails you follow changed", lines: ["A: closed → open", "B: open → closed"] },
        }),
      ],
      SITE,
    )[0].message;
    expect(one?.text).not.toContain("closed → open");
    expect(two?.text).toContain("A: closed → open");
    expect(two?.text).toContain("B: open → closed");
  });

  it("escapes HTML in names", () => {
    const [b] = buildBatches([row({ mountain_name: "<b>X&Y</b>" })], SITE);
    if (b.message?.kind !== "email") throw new Error("expected email");
    expect(b.message.html).toContain("&lt;b&gt;X&amp;Y&lt;/b&gt;");
    expect(b.message.html).not.toContain("<b>X");
  });

  it("sends other alert types from the text in details", () => {
    const [b] = buildBatches(
      [
        row({
          event_kind: "trail",
          details: { headline: "Gore: Rumor is now open", lines: ["Groomed."], path: "/m/gore#trails" },
        }),
      ],
      SITE,
    );
    if (b.message?.kind !== "email") throw new Error("expected email");
    expect(b.message.subject).toBe("Gore: Rumor is now open");
    expect(b.message.text).toContain("Groomed.");
    expect(b.message.text).toContain(`${SITE}/m/gore#trails`);
  });

  it("gives a group with no address no message", () => {
    expect(buildBatches([row({ target: null })], SITE)[0].message).toBeNull();
  });
});

describe("sendDue", () => {
  it("sends each batch and records the outcome", async () => {
    const { store, log } = fakeStore([
      row({ id: 1 }),
      row({ id: 2, channel_kind: "telegram", target: "42" }),
      row({ id: 3, user_id: "u2", target: "bad@example.com" }),
      row({ id: 4, user_id: "u3", target: null }),
    ]);
    const sent: string[] = [];
    const senders: Senders = {
      email: async (m) => {
        if (m.to.startsWith("bad")) throw new Error("Resend 422: invalid");
        sent.push(`email ${m.to}`);
      },
      telegram: async (m) => void sent.push(`telegram ${m.chatId}`),
    };
    const out = await sendDue(store, senders, SITE);
    expect(out).toEqual({ claimed: 4, sent: 2, failed: 1, skipped: 1 });
    expect(sent).toEqual(["email chris@example.com", "telegram 42"]);
    expect(log).toEqual([
      "finish 1 true",
      "finish 2 true",
      "finish 3 false Resend 422: invalid",
      "skip 4 no address for this channel",
    ]);
  });

  it("skips a channel that isn't set up instead of retrying it", async () => {
    const { store, log } = fakeStore([row({ id: 1, channel_kind: "telegram", target: "42" })]);
    const out = await sendDue(store, { email: null, telegram: null }, SITE);
    expect(out.skipped).toBe(1);
    expect(log[0]).toMatch(/^skip 1 Telegram is not set up/);
  });
});

describe("telegram bot", () => {
  it("links a chat from /start <code>", async () => {
    const { store } = fakeStore();
    const r = await handleTelegramUpdate({ message: { chat: { id: 42 }, text: "/start good" } }, store, SITE);
    expect(r).toEqual({ chatId: "42", text: expect.stringContaining("You're set") });
    const old = await handleTelegramUpdate({ message: { chat: { id: 42 }, text: "/start old" } }, store, SITE);
    expect(old?.text).toContain("expired");
    const none = await handleTelegramUpdate({ message: { chat: { id: 42 }, text: "/start" } }, store, SITE);
    expect(none?.text).toContain(`${SITE}/alerts`);
  });

  it("turns alerts off with /stop", async () => {
    const { store } = fakeStore();
    expect((await handleTelegramUpdate({ message: { chat: { id: 42 }, text: "/stop" } }, store, SITE))?.text).toContain(
      "off",
    );
    expect((await handleTelegramUpdate({ message: { chat: { id: 7 }, text: "/STOP@SkiBot" } }, store, SITE))?.text).toContain(
      "no alerts",
    );
  });

  it("ignores updates without a chat or text", async () => {
    const { store } = fakeStore();
    expect(await handleTelegramUpdate({}, store, SITE)).toBeNull();
    expect(await handleTelegramUpdate({ message: { chat: { id: 1 } } }, store, SITE)).toBeNull();
  });

  it("derives a stable webhook secret Telegram accepts", async () => {
    const a = await webhookSecret("123:abc");
    expect(a).toMatch(/^[0-9a-f]{48}$/);
    expect(await webhookSecret("123:abc")).toBe(a);
    expect(await webhookSecret("123:abd")).not.toBe(a);
    expect(sameSecret(a, a)).toBe(true);
    expect(sameSecret(a, a.slice(1))).toBe(false);
  });
});

describe("sendTest", () => {
  it("sends to each enabled channel, using the sign-in email", async () => {
    const { store } = fakeStore();
    const seen: string[] = [];
    const results = await sendTest(
      store,
      {
        email: async (m) => void seen.push(`${m.to} ${m.subject}`),
        telegram: null,
      },
      SITE,
      { id: "u1", email: "chris@example.com" },
    );
    expect(seen).toEqual(["chris@example.com Ski Tracker test alert"]);
    expect(results).toEqual([
      { channel: "email", ok: true },
      { channel: "telegram", ok: false, error: expect.stringContaining("not set up") },
    ]);
  });
});

describe("senders", () => {
  it("posts to Resend with an unsubscribe header", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchFn = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    const [b] = buildBatches([row()], SITE);
    if (b.message?.kind !== "email") throw new Error("expected email");
    await resendSender(fetchFn, "re_key", "Ski Tracker <alerts@example.com>")(b.message);
    expect(calls[0].url).toBe("https://api.resend.com/emails");
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe("Bearer re_key");
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.to).toEqual(["chris@example.com"]);
    expect(body.headers["List-Unsubscribe"]).toBe(`<${b.message.unsubscribeUrl}>`);
  });

  it("sends Telegram HTML only when the message asks for it", async () => {
    const bodies: Record<string, unknown>[] = [];
    const fetchFn = (async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return new Response('{"ok":true,"result":{}}', { status: 200 });
    }) as unknown as typeof fetch;
    const send = telegramSender(fetchFn, "t");
    await send({ kind: "telegram", chatId: "1", text: "<b>x</b>", parseMode: "HTML" });
    await send({ kind: "telegram", chatId: "1", text: "plain <x>" });
    expect(bodies[0].parse_mode).toBe("HTML");
    expect(bodies[1]).not.toHaveProperty("parse_mode");
  });

  it("throws on a Resend or Telegram error", async () => {
    const bad = (async () => new Response('{"ok":false,"description":"chat not found"}', { status: 400 })) as unknown as typeof fetch;
    await expect(telegramSender(bad, "t")({ kind: "telegram", chatId: "1", text: "x" })).rejects.toThrow(
      "chat not found",
    );
    const [b] = buildBatches([row()], SITE);
    if (b.message?.kind !== "email") throw new Error("expected email");
    await expect(resendSender(bad, "k", "f")(b.message)).rejects.toThrow("Resend 400");
  });
});

describe("scraper health alerts", () => {
  function health(over: Partial<ClaimedDelivery> = {}, details: Record<string, unknown> = {}): ClaimedDelivery {
    return row({
      event_kind: "health_problem",
      total_in: 0,
      start_date: "2026-12-05",
      end_date: "2026-12-05",
      mountain_slug: "belleayre",
      mountain_name: "Belleayre",
      details: {
        headline: "Belleayre: no conditions update since Sat Dec 5, 8:00 AM",
        lines: ["No successful check for 7 hours during the day. Is the collector running?"],
        path: "/m/belleayre",
        subject: "Ski Tracker data problem",
        audience: "admin",
        icon: "⚠️",
        ...details,
      },
      ...over,
    });
  }

  it("uses the shared subject and points admins to the Alerts page, not unsubscribe", () => {
    const [b] = buildBatches(
      [
        health(),
        health(
          { id: 2, mountain_slug: "whiteface", mountain_name: "Whiteface" },
          { headline: "Whiteface: the last 3 conditions checks failed", path: "/m/whiteface" },
        ),
      ],
      SITE,
    );
    if (b.message?.kind !== "email") throw new Error("expected email");
    expect(b.message.subject).toBe("Ski Tracker data problem");
    expect(b.message.text).toContain("Belleayre: no conditions update since Sat Dec 5, 8:00 AM");
    expect(b.message.text).toContain(`${SITE}/m/whiteface`);
    expect(b.message.text).toContain(`Turn them off: ${SITE}/alerts`);
    expect(b.message.text).not.toContain("unsubscribe");
    expect(b.message.html).not.toContain("unsubscribe");
    expect(b.message.unsubscribeUrl).toBeNull();
  });

  it("mixes a problem and a recovery under a generic subject", () => {
    const [b] = buildBatches(
      [health(), health({ id: 2, event_kind: "health_recovered" }, { subject: "Ski Tracker data back to normal" })],
      SITE,
    );
    if (b.message?.kind !== "email") throw new Error("expected email");
    expect(b.message.subject).toBe("Ski Tracker data health");
  });

  it("keeps the unsubscribe link when snow alerts ride along", () => {
    const [b] = buildBatches([health(), row({ id: 2 })], SITE);
    if (b.message?.kind !== "email") throw new Error("expected email");
    expect(b.message.subject).toBe("Snow alerts: Whiteface, Belleayre");
    expect(b.message.unsubscribeUrl).toContain("/unsubscribe?token=");
  });

  it("uses the alert's icon on Telegram", () => {
    const [b] = buildBatches([health({ channel_kind: "telegram", target: "42" })], SITE);
    if (b.message?.kind !== "telegram") throw new Error("expected telegram");
    expect(b.message.text.startsWith("⚠️ Belleayre: no conditions update")).toBe(true);
  });

  it("sends no List-Unsubscribe header without an unsubscribe link", async () => {
    const calls: RequestInit[] = [];
    const fetchFn = (async (_url: string, init: RequestInit) => {
      calls.push(init);
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    const [b] = buildBatches([health()], SITE);
    if (b.message?.kind !== "email") throw new Error("expected email");
    await resendSender(fetchFn, "k", "f")(b.message);
    expect(JSON.parse(String(calls[0].body)).headers).toBeUndefined();
  });
});

describe("access request alerts", () => {
  function request(over: Partial<ClaimedDelivery> = {}): ClaimedDelivery {
    return row({
      event_kind: "access_request",
      total_in: 0,
      start_date: "2026-12-20",
      end_date: "2026-12-20",
      mountain_slug: "",
      mountain_name: "Ski Tracker",
      details: {
        headline: "Sam asked for access to Ski Tracker",
        lines: ["sam@example.com", '"Ski buddy from Gore"', "Approve or decline it on the admin page."],
        path: "/admin",
        subject: "Ski Tracker access request",
        audience: "admin",
        icon: "🙋",
        link_label: "Open the admin page",
      },
      ...over,
    });
  }

  it("emails admins with the request and no unsubscribe or health footer", () => {
    const [b] = buildBatches([request()], SITE);
    if (b.message?.kind !== "email") throw new Error("expected email");
    expect(b.message.subject).toBe("Sam asked for access to Ski Tracker");
    expect(b.message.text).toContain("sam@example.com");
    expect(b.message.text).toContain(`${SITE}/admin`);
    expect(b.message.text).toContain("Sent to Ski Tracker admins.");
    expect(b.message.text).not.toContain("Health alerts");
    expect(b.message.html).not.toContain("unsubscribe");
    expect(b.message.unsubscribeUrl).toBeNull();
  });

  it("uses its icon and link label on Telegram", () => {
    const [b] = buildBatches([request({ channel_kind: "telegram", target: "42" })], SITE);
    if (b.message?.kind !== "telegram") throw new Error("expected telegram");
    expect(b.message.text.startsWith("🙋 Sam asked for access")).toBe(true);
    expect(b.message.text).toContain(`<a href="${SITE}/admin">Open the admin page</a>`);
  });

  it("gets a generic admin subject next to a health alert", () => {
    const health = request({
      id: 2,
      event_kind: "health_problem",
      details: { headline: "Gore: checks failed", audience: "admin", subject: "Ski Tracker data problem" },
    });
    const [b] = buildBatches([request(), health], SITE);
    if (b.message?.kind !== "email") throw new Error("expected email");
    expect(b.message.subject).toBe("Ski Tracker admin alerts");
    expect(b.message.text).toContain("Sent to Ski Tracker admins.");
  });

  it("leaves itself out of a snow-alert subject", () => {
    const [b] = buildBatches([request(), row({ id: 2 })], SITE);
    if (b.message?.kind !== "email") throw new Error("expected email");
    expect(b.message.subject).toBe("Snow alerts: Whiteface");
  });
});
