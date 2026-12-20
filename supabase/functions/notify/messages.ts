// Turns claimed alert deliveries into one email or Telegram message per
// recipient. Pure functions, so they're tested in Node and run in Deno.

/** One row of ski.claim_due_deliveries(). */
export type ClaimedDelivery = {
  id: number;
  user_id: string;
  channel_kind: "email" | "telegram";
  /** Email address or Telegram chat id. Null when the user has no email. */
  target: string | null;
  unsubscribe_token: string;
  reason: "new" | "upgrade";
  total_in: number;
  /** "storm" and "powder" are built in; any other kind must carry `details.headline`. */
  event_kind: string;
  start_date: string;
  end_date: string;
  details: unknown;
  mountain_slug: string;
  mountain_name: string;
};

export type EmailMessage = {
  kind: "email";
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Null for admin health alerts, which the unsubscribe link doesn't cover. */
  unsubscribeUrl: string | null;
};
/** `parseMode` "HTML" means `text` is Telegram HTML (escaped, with <a> links). */
export type TelegramMessage = { kind: "telegram"; chatId: string; text: string; parseMode?: "HTML" };
export type OutgoingMessage = EmailMessage | TelegramMessage;

/** A message and the deliveries it covers. */
export type Batch = { ids: number[]; message: OutgoingMessage | null };

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-02" → { weekday: "Wed", day: "Dec 2" }, without time-zone drift. */
function dayParts(iso: string): { weekday: string; day: string } {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return {
    weekday: WEEKDAY[date.getUTCDay()],
    day: `${MONTH[m - 1]} ${d}`,
  };
}

/** "Wed Dec 2" or "Wed Dec 2 to Fri Dec 4". */
export function dateSpan(start: string, end: string): string {
  const a = dayParts(start);
  if (start === end) return `${a.weekday} ${a.day}`;
  const b = dayParts(end);
  return `${a.weekday} ${a.day} to ${b.weekday} ${b.day}`;
}

/** 7 → `7"`, 6.5 → `6.5"`. */
export function inches(n: number): string {
  return `${Math.round(Number(n) * 10) / 10}"`;
}

type StormDay = { date: string; in: number };

function stormDays(details: unknown): StormDay[] {
  if (!Array.isArray(details)) return [];
  return details.filter(
    (d): d is StormDay =>
      typeof d === "object" && d !== null && typeof d.date === "string" && typeof d.in === "number",
  );
}

/**
 * Other alert types (a followed trail changing status, say) plug in without
 * touching the sender: their ski.alert_events row puts the text in `details`
 * as {"headline": "...", "lines": ["..."], "path": "/m/gore"}.
 */
type CustomDetails = {
  headline: string;
  lines?: unknown;
  path?: unknown;
  /** Email subject when every row in the message shares it. */
  subject?: unknown;
  /** Telegram line prefix instead of the snowflake. */
  icon?: unknown;
  /** "admin": a scraper-health alert or access request, which the email unsubscribe link doesn't stop. */
  audience?: unknown;
  /** Link text instead of "Open <mountain>". */
  link_label?: unknown;
};

function custom(d: ClaimedDelivery): CustomDetails | null {
  const x = d.details as Record<string, unknown> | null;
  return x && typeof x === "object" && !Array.isArray(x) && typeof x.headline === "string"
    ? (x as CustomDetails)
    : null;
}

/** The one-line headline for a delivery, e.g. `Whiteface: 11" forecast Wed Dec 2 to Thu Dec 3`. */
export function headline(d: ClaimedDelivery): string {
  const c = custom(d);
  if (c) return c.headline;
  if (d.event_kind === "powder") {
    return `${d.mountain_name}: ${inches(d.total_in)} of new snow in the past 24 hours`;
  }
  const span = dateSpan(d.start_date, d.end_date);
  if (d.reason === "upgrade") {
    return `${d.mountain_name}: storm forecast grew to ${inches(d.total_in)}, ${span}`;
  }
  return `${d.mountain_name}: ${inches(d.total_in)} forecast ${span}`;
}

/** Extra lines under the headline: the day-by-day split, or lifts open. */
export function detailLines(d: ClaimedDelivery): string[] {
  const c = custom(d);
  if (c) {
    const lines = Array.isArray(c.lines) ? c.lines.filter((l): l is string => typeof l === "string") : [];
    // One followed trail changing: the headline ("Gore: Tahawus is now open")
    // already says what the single "Tahawus: closed → open" line would.
    if (d.event_kind === "trail_status" && lines.length === 1) return [];
    return lines;
  }
  if (d.event_kind === "storm") {
    const days = stormDays(d.details);
    if (days.length < 2) return ["At the summit, per Open-Meteo."];
    const split = days.map((x) => `${dayParts(x.date).weekday} ${inches(x.in)}`).join(", ");
    return [`${split} at the summit, per Open-Meteo.`];
  }
  const info = (d.details ?? {}) as Record<string, unknown>;
  const open = info.lifts_open;
  const total = info.lifts_total;
  if (typeof open === "number" && typeof total === "number") {
    return [`From the resort's report. ${open} of ${total} lifts open.`];
  }
  return ["From the resort's report."];
}

function linkLabel(d: ClaimedDelivery): string {
  const label = custom(d)?.link_label;
  return typeof label === "string" && label ? label : `Open ${d.mountain_name}`;
}

function linkFor(siteUrl: string, d: ClaimedDelivery): string {
  const path = custom(d)?.path;
  if (typeof path === "string" && path.startsWith("/") && !path.startsWith("//")) return `${siteUrl}${path}`;
  return `${siteUrl}/m/${encodeURIComponent(d.mountain_slug)}`;
}

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** True when every row is an admin-only alert (health problems, access requests). */
function adminOnly(rows: ClaimedDelivery[]): boolean {
  return rows.length > 0 && rows.every((r) => custom(r)?.audience === "admin");
}

/** Health alerts can be switched off on the Alerts page; access requests can't. */
function healthOnly(rows: ClaimedDelivery[]): boolean {
  return adminOnly(rows) && rows.every((r) => r.event_kind.startsWith("health_"));
}

/** The admin email footer, as [text, html]. */
function adminFooter(rows: ClaimedDelivery[], settingsUrl: string): [string, string] {
  if (healthOnly(rows)) {
    return [
      `Health alerts go to Ski Tracker admins. Turn them off: ${settingsUrl}`,
      `Health alerts go to Ski Tracker admins. <a href="${escapeHtml(settingsUrl)}">Turn them off</a>`,
    ];
  }
  return ["Sent to Ski Tracker admins.", "Sent to Ski Tracker admins."];
}

function subjectFor(rows: ClaimedDelivery[]): string {
  const subjects = new Set(rows.map((r) => custom(r)?.subject));
  if (rows.length > 1 && subjects.size === 1) {
    const [only] = subjects;
    if (typeof only === "string" && only) return only;
  }
  if (rows.length > 1 && healthOnly(rows)) return "Ski Tracker data health";
  if (rows.length > 1 && adminOnly(rows)) return "Ski Tracker admin alerts";
  if (rows.length === 1) {
    const d = rows[0];
    if (custom(d)) return headline(d);
    return d.event_kind === "powder"
      ? `Fresh snow: ${d.mountain_name}, ${inches(d.total_in)}`
      : `${d.reason === "upgrade" ? "Bigger storm" : "Snow alert"}: ${d.mountain_name}, ${inches(d.total_in)} ${dateSpan(d.start_date, d.end_date)}`;
  }
  const names = [...new Set(rows.filter((r) => r.mountain_slug).map((r) => r.mountain_name))];
  return `Snow alerts: ${names.join(", ")}`;
}

export function emailMessage(rows: ClaimedDelivery[], siteUrl: string): EmailMessage | null {
  const to = rows[0]?.target;
  if (!to) return null;
  const unsubscribeUrl = `${siteUrl}/unsubscribe?token=${encodeURIComponent(rows[0].unsubscribe_token)}`;
  const settingsUrl = `${siteUrl}/alerts`;

  const textBlocks = rows.map((d) =>
    [headline(d), ...detailLines(d), linkFor(siteUrl, d)].join("\n"),
  );
  // Admins get health alerts whatever their snow-alert email setting, so the
  // unsubscribe link wouldn't stop them; point to the Alerts page instead.
  const admin = adminOnly(rows);
  const [adminText, adminHtml] = adminFooter(rows, settingsUrl);
  const text = [
    ...textBlocks,
    admin ? adminText : `Change your alerts: ${settingsUrl}\nStop these emails: ${unsubscribeUrl}`,
  ].join("\n\n");

  const htmlBlocks = rows.map(
    (d) =>
      `<p><strong><a href="${escapeHtml(linkFor(siteUrl, d))}">${escapeHtml(headline(d))}</a></strong><br>` +
      detailLines(d).map(escapeHtml).join("<br>") +
      "</p>",
  );
  const html =
    `<div style="font-family:system-ui,-apple-system,sans-serif;font-size:15px;line-height:1.5">` +
    htmlBlocks.join("") +
    (admin
      ? `<p style="color:#666;font-size:13px">${adminHtml}</p></div>`
      : `<p style="color:#666;font-size:13px"><a href="${escapeHtml(settingsUrl)}">Change your alerts</a> · ` +
        `<a href="${escapeHtml(unsubscribeUrl)}">Stop these emails</a></p></div>`);

  return {
    kind: "email",
    to,
    subject: subjectFor(rows),
    text,
    html,
    unsubscribeUrl: admin ? null : unsubscribeUrl,
  };
}

export function telegramMessage(rows: ClaimedDelivery[], siteUrl: string): TelegramMessage | null {
  const chatId = rows[0]?.target;
  if (!chatId) return null;
  // HTML mode, so links read "Open Whiteface" instead of a bare address.
  const link = (href: string, label: string) => `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
  const blocks = rows.map((d) => {
    const icon = custom(d)?.icon;
    return [
      `${typeof icon === "string" && icon ? icon : "❄️"} ${escapeHtml(headline(d))}`,
      ...detailLines(d).map(escapeHtml),
      link(linkFor(siteUrl, d), linkLabel(d)),
    ].join("\n");
  });
  const text = [
    ...blocks,
    `${link(`${siteUrl}/alerts`, "Change alerts")} · Send /stop to turn these off.`,
  ].join("\n\n");
  return { kind: "telegram", chatId, text, parseMode: "HTML" };
}

/**
 * Groups deliveries by recipient and channel, so someone following three
 * mountains gets one message, not three. A group with no address (a user with
 * no email) gets a null message and should be skipped.
 */
export function buildBatches(rows: ClaimedDelivery[], siteUrl: string): Batch[] {
  const groups = new Map<string, ClaimedDelivery[]>();
  for (const r of rows) {
    const key = `${r.user_id}|${r.channel_kind}|${r.target ?? ""}`;
    const list = groups.get(key);
    if (list) list.push(r);
    else groups.set(key, [r]);
  }
  const site = siteUrl.replace(/\/+$/, "");
  return [...groups.values()].map((group) => {
    // Storms first, then powder; each by mountain.
    const rank = (k: string) => (k === "storm" ? 0 : k === "powder" ? 1 : 2);
    group.sort(
      (a, b) =>
        rank(a.event_kind) - rank(b.event_kind) || a.mountain_name.localeCompare(b.mountain_name),
    );
    // An upgrade replaces an older line for the same storm in the same batch.
    const latest = new Map<string, ClaimedDelivery>();
    for (const r of group) {
      const k = `${r.event_kind}|${r.mountain_slug}|${r.start_date}`;
      const prev = latest.get(k);
      if (!prev || Number(r.total_in) >= Number(prev.total_in)) {
        // A storm first heard about in this message is news, not "grew".
        latest.set(k, prev?.reason === "new" ? { ...r, reason: "new" } : r);
      } else if (r.reason === "new") {
        latest.set(k, { ...prev, reason: "new" });
      }
    }
    const shown = [...latest.values()];
    const message =
      group[0].channel_kind === "email" ? emailMessage(shown, site) : telegramMessage(shown, site);
    return { ids: group.map((r) => r.id), message };
  });
}

/** The message the Alerts page's "Send a test" button sends. */
export function testMessage(
  kind: "email" | "telegram",
  target: string,
  siteUrl: string,
  unsubscribeToken: string,
): OutgoingMessage {
  const site = siteUrl.replace(/\/+$/, "");
  const line = "Test alert from Ski Tracker. Snow alerts for the mountains you follow will arrive like this.";
  if (kind === "telegram") {
    return { kind, chatId: target, text: `❄️ ${line}\n\nChange alerts: ${site}/alerts` };
  }
  const unsubscribeUrl = `${site}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;
  return {
    kind,
    to: target,
    subject: "Ski Tracker test alert",
    text: `${line}\n\nChange your alerts: ${site}/alerts\nStop these emails: ${unsubscribeUrl}`,
    html: `<p>${escapeHtml(line)}</p><p style="color:#666;font-size:13px"><a href="${escapeHtml(`${site}/alerts`)}">Change your alerts</a> · <a href="${escapeHtml(unsubscribeUrl)}">Stop these emails</a></p>`,
    unsubscribeUrl,
  };
}
