// The digest function's flow, kept free of Deno and Supabase so it can be
// tested in Node with fakes. index.ts wires in the real store and Resend.
import type { EmailMessage } from "../notify/messages.ts";
import { assembleDigest, digestEmail, isQuiet, type DigestRows } from "./digest.ts";

/** One row of ski.claim_due_digests() / ski.digest_for_user(). */
export type DueDigest = {
  user_id: string;
  email: string | null;
  mountain_ids: number[] | null;
  skip_quiet: boolean;
  unsubscribe_token: string | null;
  /** Eastern calendar date, YYYY-MM-DD. */
  local_date: string;
};

export type DigestStore = {
  /** ski.claim_due_digests(): due members, already marked sent for today. */
  claim(): Promise<DueDigest[]>;
  /** ski.release_digest(): undo a claim so the next hourly run retries. */
  release(userId: string, date: string): Promise<void>;
  /** ski.digest_for_user(): one member's settings, for a test send. */
  forUser(userId: string): Promise<DueDigest | null>;
  /** ski.unsubscribe_digest(): true when the token matched. */
  unsubscribe(token: string): Promise<boolean>;
  /** Latest conditions, forecasts and NWS alerts for these active mountains. */
  load(mountainIds: number[], today: string): Promise<DigestRows>;
};

export type SendEmail = (m: EmailMessage) => Promise<void>;

export type DigestSummary = { claimed: number; sent: number; quiet: number; failed: number };

/** Builds one member's email, or null when it should be skipped as quiet. */
export function buildFor(
  due: DueDigest,
  rows: DigestRows,
  siteUrl: string,
  opts: { ignoreQuiet?: boolean } = {},
): EmailMessage | null {
  if (!due.email) return null;
  const ids = new Set((due.mountain_ids ?? []).map(Number));
  const mine: DigestRows = {
    conditions: rows.conditions.filter((c) => ids.has(Number(c.mountain_id))),
    forecasts: rows.forecasts.filter((f) => ids.has(Number(f.mountain_id))),
    alerts: rows.alerts.filter((a) => ids.has(Number(a.mountain_id))),
  };
  const mountains = assembleDigest(mine, due.local_date);
  if (!opts.ignoreQuiet && due.skip_quiet && isQuiet(mountains)) return null;
  return digestEmail({
    to: due.email,
    today: due.local_date,
    mountains,
    siteUrl,
    unsubscribeToken: due.unsubscribe_token,
  });
}

function errorText(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).slice(0, 300);
}

/** Sends every due digest. A failed send is released for the next run. */
export async function sendDueDigests(
  store: DigestStore,
  send: SendEmail,
  siteUrl: string,
): Promise<DigestSummary> {
  const due = await store.claim();
  const out: DigestSummary = { claimed: due.length, sent: 0, quiet: 0, failed: 0 };
  if (!due.length) return out;

  // One load for everyone: members mostly share mountains. Members' dates are
  // all the same Eastern day.
  const allIds = [...new Set(due.flatMap((d) => (d.mountain_ids ?? []).map(Number)))];
  const rows = allIds.length
    ? await store.load(allIds, due[0].local_date)
    : { conditions: [], forecasts: [], alerts: [] };

  for (const d of due) {
    const message = buildFor(d, rows, siteUrl);
    if (!message) {
      out.quiet += 1;
      continue;
    }
    try {
      await send(message);
      out.sent += 1;
    } catch (e) {
      console.error(`digest for ${d.user_id} failed: ${errorText(e)}`);
      await store.release(d.user_id, d.local_date);
      out.failed += 1;
    }
  }
  return out;
}

/**
 * "Send me one now" from the settings page: today's digest for one member,
 * sent even when it's quiet or not one of their days. Doesn't count as the
 * day's digest.
 */
export async function sendTestDigest(
  store: DigestStore,
  send: SendEmail,
  siteUrl: string,
  userId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const due = await store.forUser(userId);
  if (!due) return { ok: false, error: "ski members only" };
  if (!due.email) return { ok: false, error: "no email address" };
  const ids = (due.mountain_ids ?? []).map(Number);
  const rows = ids.length
    ? await store.load(ids, due.local_date)
    : { conditions: [], forecasts: [], alerts: [] };
  const message = buildFor(due, rows, siteUrl, { ignoreQuiet: true });
  if (!message) return { ok: false, error: "no email address" };
  try {
    await send(message);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorText(e) };
  }
}
