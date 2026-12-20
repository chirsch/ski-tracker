// The morning digest: turns the latest reports, forecasts and NWS alerts for a
// member's mountains into one email. Pure functions, so they're tested in Node
// and run in Deno. index.ts wires in the database and Resend.
import { goDayWeek, type GoDayForecastDay, type GoDayScore } from "@ski/core";
import type { EmailMessage } from "../notify/messages.ts";

/** How many days of forecast snow the "coming up" line adds up, today included. */
export const OUTLOOK_DAYS = 3;
/** A forecast this small doesn't count as "snow on the way". */
export const SNOW_ON_THE_WAY_IN = 1;

/** One row of ski.latest_conditions (the columns the digest reads). */
export type ConditionsRow = {
  mountain_id: number;
  slug: string;
  name: string;
  timezone: string;
  snapshot_id: number | null;
  report_updated_at: string | null;
  lifts_open: number | null;
  lifts_total: number | null;
  trails_open: number | null;
  trails_total: number | null;
  base_depth_min_in: number | null;
  base_depth_max_in: number | null;
  new_snow_24h_in: number | null;
  new_snow_7d_in: number | null;
  surface_primary: string | null;
};

/** One row of ski.forecasts. */
export type ForecastRow = {
  mountain_id: number;
  elevation: "base" | "summit";
  fetched_at: string;
  forecast_date: string;
  hi_f: number | null;
  lo_f: number | null;
  snowfall_in: number | null;
  weather_code: number | null;
  wind_max_mph: number | null;
};

/** One row of ski.active_weather_alerts. */
export type WeatherAlertRow = { mountain_id: number; event: string; severity: string };

export type DigestRows = {
  conditions: ConditionsRow[];
  forecasts: ForecastRow[];
  alerts: WeatherAlertRow[];
};

/** Everything the email says about one mountain. */
export type DigestMountain = {
  slug: string;
  name: string;
  hasReport: boolean;
  /** The resort's report time, or null. */
  reportUpdatedAt: string | null;
  liftsOpen: number | null;
  liftsTotal: number | null;
  trailsOpen: number | null;
  trailsTotal: number | null;
  newSnow24hIn: number | null;
  baseMinIn: number | null;
  baseMaxIn: number | null;
  surface: string | null;
  /** Today's base forecast, with the summit's wind where there is one. */
  today: { hiF: number | null; loF: number | null; snowIn: number | null; windMph: number | null } | null;
  /** Forecast snow over the next OUTLOOK_DAYS days, or null without a forecast. */
  outlookSnowIn: number | null;
  /** Active NWS alert names, e.g. "Winter Storm Warning". */
  alerts: string[];
  score: GoDayScore | null;
};

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** "2026-12-20" plus n days. */
export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Rows of the newest fetch at one elevation. */
function newestFetch(rows: readonly ForecastRow[], elevation: "base" | "summit"): ForecastRow[] {
  const at = rows.filter((r) => r.elevation === elevation);
  if (!at.length) return [];
  const newest = Math.max(...at.map((r) => Date.parse(r.fetched_at)));
  return at.filter((r) => Date.parse(r.fetched_at) === newest);
}

/**
 * Forecast days from `today` on, from the newest base fetch, with the summit's
 * wind (that's what puts lifts on hold), the same way the site scores them.
 */
function forecastDays(rows: readonly ForecastRow[], today: string): GoDayForecastDay[] {
  const summitWind = new Map(
    newestFetch(rows, "summit").map((r) => [r.forecast_date, num(r.wind_max_mph)]),
  );
  return newestFetch(rows, "base")
    .filter((r) => r.forecast_date >= today)
    .sort((a, b) => a.forecast_date.localeCompare(b.forecast_date))
    .map((r) => ({
      date: r.forecast_date,
      hiF: num(r.hi_f),
      loF: num(r.lo_f),
      snowfallIn: num(r.snowfall_in),
      weatherCode: num(r.weather_code),
      windMaxMph: summitWind.get(r.forecast_date) ?? num(r.wind_max_mph),
    }));
}

/**
 * One DigestMountain per conditions row, best go-day score first (mountains
 * with no score last, then by name).
 */
export function assembleDigest(rows: DigestRows, today: string): DigestMountain[] {
  const out = rows.conditions.map((c): DigestMountain => {
    const days = forecastDays(
      rows.forecasts.filter((f) => f.mountain_id === c.mountain_id),
      today,
    );
    const hasReport = c.snapshot_id != null;
    const current = hasReport
      ? {
          newSnow24hIn: num(c.new_snow_24h_in),
          newSnow7dIn: num(c.new_snow_7d_in),
          liftsOpen: num(c.lifts_open),
          liftsTotal: num(c.lifts_total),
          trailsOpen: num(c.trails_open),
          trailsTotal: num(c.trails_total),
          surface: c.surface_primary,
        }
      : null;
    const score = goDayWeek(current, days, today).find((d) => d.date === today)?.score ?? null;
    const t = days.find((d) => d.date === today);
    const outlook = days.filter((d) => d.date < addDays(today, OUTLOOK_DAYS));
    const withSnow = outlook.filter((d) => d.snowfallIn != null);
    return {
      slug: c.slug,
      name: c.name,
      hasReport,
      reportUpdatedAt: c.report_updated_at,
      liftsOpen: num(c.lifts_open),
      liftsTotal: num(c.lifts_total),
      trailsOpen: num(c.trails_open),
      trailsTotal: num(c.trails_total),
      newSnow24hIn: num(c.new_snow_24h_in),
      baseMinIn: num(c.base_depth_min_in),
      baseMaxIn: num(c.base_depth_max_in),
      surface: c.surface_primary,
      today: t
        ? { hiF: t.hiF ?? null, loF: t.loF ?? null, snowIn: t.snowfallIn ?? null, windMph: t.windMaxMph ?? null }
        : null,
      outlookSnowIn: withSnow.length ? withSnow.reduce((s, d) => s + Math.max(0, d.snowfallIn ?? 0), 0) : null,
      alerts: [...new Set(rows.alerts.filter((a) => a.mountain_id === c.mountain_id).map((a) => a.event))],
      score,
    };
  });
  return out.sort(
    (a, b) =>
      (b.score?.score ?? -1) - (a.score?.score ?? -1) || a.name.localeCompare(b.name),
  );
}

/**
 * True when there's nothing worth an email: no mountain has anything open,
 * no new snow, and no snow on the way.
 */
export function isQuiet(mountains: readonly DigestMountain[]): boolean {
  return mountains.every(
    (m) =>
      !(m.liftsOpen && m.liftsOpen > 0) &&
      !(m.trailsOpen && m.trailsOpen > 0) &&
      !(m.newSnow24hIn && m.newSnow24hIn >= SNOW_ON_THE_WAY_IN) &&
      !(m.outlookSnowIn != null && m.outlookSnowIn >= SNOW_ON_THE_WAY_IN),
  );
}

// ---------------------------------------------------------------- text

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-20" → "Sun Dec 20". */
export function dayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${MONTH[m - 1]} ${d}`;
}

/** 7 → `7"`, 6.46 → `6.5"`. */
export function inches(n: number): string {
  return `${Math.round(n * 10) / 10}"`;
}

const timeFmt = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/New_York",
});
const dateFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });

/** "6:40 AM" for a report from today, "Sat Dec 19" for an older one. */
export function reportAge(at: string | null, today: string): string | null {
  if (!at) return null;
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return null;
  const day = dateFmt.format(d);
  return day === today ? timeFmt.format(d) : dayLabel(day);
}

/** "Great 82", or "Closed". */
export function scoreText(s: GoDayScore | null): string | null {
  if (!s) return null;
  return s.label === "Closed" ? "Closed" : `${s.label} ${s.score}`;
}

/** The lines under a mountain's name. */
export function mountainLines(m: DigestMountain, today: string): string[] {
  const lines: string[] = [];
  if (m.hasReport) {
    const parts: string[] = [];
    if (m.newSnow24hIn != null && m.newSnow24hIn > 0) parts.push(`${inches(m.newSnow24hIn)} new in 24h`);
    if (m.trailsOpen != null)
      parts.push(m.trailsTotal ? `${m.trailsOpen}/${m.trailsTotal} trails` : `${m.trailsOpen} trails`);
    if (m.liftsOpen != null)
      parts.push(m.liftsTotal ? `${m.liftsOpen}/${m.liftsTotal} lifts` : `${m.liftsOpen} lifts`);
    if (m.baseMinIn != null && m.baseMaxIn != null && m.baseMaxIn !== m.baseMinIn)
      parts.push(`base ${Math.round(m.baseMinIn)}–${inches(m.baseMaxIn)}`);
    else if (m.baseMaxIn != null || m.baseMinIn != null)
      parts.push(`base ${inches((m.baseMaxIn ?? m.baseMinIn)!)}`);
    if (m.surface) parts.push(m.surface);
    const age = reportAge(m.reportUpdatedAt, today);
    lines.push(`${parts.join(" · ") || "No numbers in the report"}${age ? ` (report ${age})` : ""}`);
  } else {
    lines.push("No resort report yet.");
  }
  if (m.today) {
    const parts: string[] = [];
    if (m.today.hiF != null || m.today.loF != null)
      parts.push(
        [m.today.hiF, m.today.loF]
          .filter((x): x is number => x != null)
          .map((x) => `${Math.round(x)}°`)
          .join(" / ") + "F",
      );
    if (m.today.snowIn != null && m.today.snowIn >= 0.1) parts.push(`${inches(m.today.snowIn)} snow`);
    if (m.today.windMph != null) parts.push(`wind ${Math.round(m.today.windMph)} mph`);
    if (parts.length) lines.push(`Today: ${parts.join(", ")}`);
  }
  if (m.outlookSnowIn != null && m.outlookSnowIn >= SNOW_ON_THE_WAY_IN) {
    lines.push(`Next ${OUTLOOK_DAYS} days: ${inches(m.outlookSnowIn)} forecast`);
  }
  for (const a of m.alerts) lines.push(`⚠ ${a}`);
  return lines;
}

/** "Sun Dec 20: Whiteface Great 82, Gore Good 64 +1 more". */
export function digestSubject(mountains: readonly DigestMountain[], today: string): string {
  const scored = mountains.filter((m) => m.score);
  if (!scored.length) return `Ski morning, ${dayLabel(today)}`;
  const top = scored.slice(0, 2).map((m) => `${m.name} ${scoreText(m.score)}`);
  const more = mountains.length - top.length;
  return `${dayLabel(today)}: ${top.join(", ")}${more > 0 ? ` +${more} more` : ""}`;
}

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export type DigestEmailInput = {
  to: string;
  today: string;
  mountains: readonly DigestMountain[];
  siteUrl: string;
  /** Null for a test send from the settings page before the member has a row. */
  unsubscribeToken: string | null;
};

/** The digest email. With no mountains it says how to pick some. */
export function digestEmail(input: DigestEmailInput): EmailMessage {
  const site = input.siteUrl.replace(/\/+$/, "");
  const settingsUrl = `${site}/alerts#digest`;
  const unsubscribeUrl = input.unsubscribeToken
    ? `${site}/unsubscribe/digest?token=${encodeURIComponent(input.unsubscribeToken)}`
    : null;
  const logUrl = `${site}/season`;
  const link = (m: DigestMountain) => `${site}/m/${encodeURIComponent(m.slug)}`;
  const intro = `Your mountains this morning, ${dayLabel(input.today)}.`;
  const nudge = "Skiing today? Log your day so next season has something to compare with.";

  const blocks = input.mountains.map((m) => {
    const score = scoreText(m.score);
    return { title: `${m.name}${score ? ` · ${score}` : ""}`, lines: mountainLines(m, input.today), href: link(m) };
  });

  const empty = blocks.length === 0;
  const emptyText = "You don't follow any mountains yet, so there's nothing to report.";

  const footerText = [
    `Change the digest: ${settingsUrl}`,
    ...(unsubscribeUrl ? [`Stop these emails: ${unsubscribeUrl}`] : []),
  ].join("\n");
  const text = [
    intro,
    ...(empty
      ? [`${emptyText} Pick some: ${settingsUrl}`]
      : blocks.map((b) => [b.title, ...b.lines, b.href].join("\n"))),
    `${nudge} ${logUrl}`,
    footerText,
  ].join("\n\n");

  const muted = "color:#666;font-size:13px";
  const html =
    `<div style="font-family:system-ui,-apple-system,sans-serif;font-size:15px;line-height:1.5;max-width:560px">` +
    `<p style="margin:0 0 16px">${escapeHtml(intro)}</p>` +
    (empty
      ? `<p>${escapeHtml(emptyText)} <a href="${escapeHtml(settingsUrl)}">Pick some</a>.</p>`
      : blocks
          .map(
            (b) =>
              `<div style="margin:0 0 16px;padding:12px 14px;border:1px solid #ddd;border-radius:8px">` +
              `<div style="font-weight:600;font-size:16px"><a href="${escapeHtml(b.href)}" style="color:inherit">${escapeHtml(b.title)}</a></div>` +
              b.lines.map((l) => `<div>${escapeHtml(l)}</div>`).join("") +
              `</div>`,
          )
          .join("")) +
    `<p>${escapeHtml(nudge.replace(/ Log your day.*$/, ""))} <a href="${escapeHtml(logUrl)}">Log your day</a> so next season has something to compare with.</p>` +
    `<p style="${muted}"><a href="${escapeHtml(settingsUrl)}">Change the digest</a>` +
    (unsubscribeUrl ? ` · <a href="${escapeHtml(unsubscribeUrl)}">Stop these emails</a>` : "") +
    `</p></div>`;

  return {
    kind: "email",
    to: input.to,
    subject: empty ? `Ski morning, ${dayLabel(input.today)}` : digestSubject(input.mountains, input.today),
    text,
    html,
    unsubscribeUrl,
  };
}
