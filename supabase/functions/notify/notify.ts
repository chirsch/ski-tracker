// The `notify` function's logic, kept free of Deno and Supabase so it can be
// tested in Node with fakes. index.ts wires in the real store and senders.
import {
  buildBatches,
  testMessage,
  type ClaimedDelivery,
  type EmailMessage,
  type OutgoingMessage,
  type TelegramMessage,
} from "./messages.ts";

export type Store = {
  /** ski.claim_due_deliveries(): due rows, now marked `sending`. */
  claim(): Promise<ClaimedDelivery[]>;
  /** ski.finish_deliveries(): sent, or back in the queue. */
  finish(ids: number[], ok: boolean, error?: string): Promise<void>;
  /** Marks deliveries skipped for good (no address, channel not set up). */
  skip(ids: number[], reason: string): Promise<void>;
  linkTelegram(token: string, chatId: string): Promise<"linked" | "expired" | "unknown">;
  /** Switches off Telegram alerts for a chat. Returns how many channels changed. */
  disableTelegram(chatId: string): Promise<number>;
  /** ski.unsubscribe_alerts(): the channel kind switched off, or null. */
  unsubscribe(token: string): Promise<string | null>;
  /** The user's enabled channels, for a test message. */
  channelsFor(
    userId: string,
  ): Promise<{ kind: "email" | "telegram"; target: string | null; unsubscribe_token: string }[]>;
};

export type Senders = {
  /** Null when Resend isn't configured. */
  email: ((m: EmailMessage) => Promise<void>) | null;
  /** Null when the Telegram bot isn't configured. */
  telegram: ((m: TelegramMessage) => Promise<void>) | null;
};

export type SendSummary = { claimed: number; sent: number; failed: number; skipped: number };

function errorText(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).slice(0, 500);
}

async function deliver(senders: Senders, m: OutgoingMessage): Promise<void> {
  if (m.kind === "email") {
    if (!senders.email) throw new NotConfigured("email is not set up (RESEND_API_KEY, ALERTS_FROM)");
    await senders.email(m);
  } else {
    if (!senders.telegram) throw new NotConfigured("Telegram is not set up (TELEGRAM_BOT_TOKEN)");
    await senders.telegram(m);
  }
}

export class NotConfigured extends Error {}

/** Sends everything that is due, one message per recipient and channel. */
export async function sendDue(store: Store, senders: Senders, siteUrl: string): Promise<SendSummary> {
  const rows = await store.claim();
  const out: SendSummary = { claimed: rows.length, sent: 0, failed: 0, skipped: 0 };
  for (const batch of buildBatches(rows, siteUrl)) {
    if (!batch.message) {
      await store.skip(batch.ids, "no address for this channel");
      out.skipped += batch.ids.length;
      continue;
    }
    try {
      await deliver(senders, batch.message);
      await store.finish(batch.ids, true);
      out.sent += batch.ids.length;
    } catch (e) {
      if (e instanceof NotConfigured) {
        await store.skip(batch.ids, e.message);
        out.skipped += batch.ids.length;
      } else {
        await store.finish(batch.ids, false, errorText(e));
        out.failed += batch.ids.length;
      }
    }
  }
  return out;
}

/** The parts of a Telegram update the bot reads. */
export type TelegramUpdate = {
  message?: { chat?: { id?: number | string }; text?: string };
};

/**
 * Handles a message sent to the bot: `/start <code>` links the chat to the
 * user who made the code on the Alerts page, `/stop` switches alerts off.
 * Returns the reply to send, or null to stay quiet.
 */
export async function handleTelegramUpdate(
  update: TelegramUpdate,
  store: Store,
  siteUrl: string,
): Promise<{ chatId: string; text: string } | null> {
  const chat = update.message?.chat?.id;
  const text = update.message?.text?.trim() ?? "";
  if (chat === undefined || chat === null || !text) return null;
  const chatId = String(chat);
  const site = siteUrl.replace(/\/+$/, "");
  const [command, arg] = text.split(/\s+/, 2);
  const cmd = command.toLowerCase().replace(/@.*$/, "");

  if (cmd === "/start") {
    if (!arg) {
      return {
        chatId,
        text: `To get snow alerts here, open ${site}/alerts and press Connect Telegram.`,
      };
    }
    const result = await store.linkTelegram(arg, chatId);
    if (result === "linked") {
      return {
        chatId,
        text: "You're set. Snow alerts for the mountains you follow will arrive here. Send /stop to turn them off.",
      };
    }
    return {
      chatId,
      text:
        result === "expired"
          ? `That link has expired. Open ${site}/alerts and press Connect Telegram again.`
          : `That link didn't work. Open ${site}/alerts and press Connect Telegram again.`,
    };
  }
  if (cmd === "/stop") {
    const n = await store.disableTelegram(chatId);
    return {
      chatId,
      text: n
        ? `Telegram alerts are off. Turn them back on at ${site}/alerts.`
        : "There were no alerts going to this chat.",
    };
  }
  return { chatId, text: `Send /stop to turn off alerts, or change them at ${site}/alerts.` };
}

/** Sends a test message to each of the user's enabled channels. */
export async function sendTest(
  store: Store,
  senders: Senders,
  siteUrl: string,
  user: { id: string; email: string | null },
): Promise<{ channel: string; ok: boolean; error?: string }[]> {
  const channels = await store.channelsFor(user.id);
  const results: { channel: string; ok: boolean; error?: string }[] = [];
  for (const ch of channels) {
    const target = ch.kind === "email" ? user.email : ch.target;
    if (!target) {
      results.push({ channel: ch.kind, ok: false, error: "no address" });
      continue;
    }
    try {
      await deliver(senders, testMessage(ch.kind, target, siteUrl, ch.unsubscribe_token));
      results.push({ channel: ch.kind, ok: true });
    } catch (e) {
      results.push({ channel: ch.kind, ok: false, error: errorText(e) });
    }
  }
  return results;
}

// ---------------------------------------------------------------- senders

type Fetch = typeof fetch;

/** Sends through Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email). */
export function resendSender(fetchFn: Fetch, apiKey: string, from: string) {
  return async (m: EmailMessage): Promise<void> => {
    const res = await fetchFn("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        from,
        to: [m.to],
        subject: m.subject,
        text: m.text,
        html: m.html,
        ...(m.unsubscribeUrl ? { headers: { "List-Unsubscribe": `<${m.unsubscribeUrl}>` } } : {}),
      }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
  };
}

/** Calls one Telegram Bot API method. */
export async function telegramCall(
  fetchFn: Fetch,
  botToken: string,
  method: string,
  body: Record<string, unknown>,
): Promise<unknown> {
  const res = await fetchFn(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string; result?: unknown };
  if (!res.ok || data.ok !== true) {
    throw new Error(`Telegram ${method} ${res.status}: ${data.description ?? "failed"}`);
  }
  return data.result;
}

export function telegramSender(fetchFn: Fetch, botToken: string) {
  return async (m: TelegramMessage): Promise<void> => {
    await telegramCall(fetchFn, botToken, "sendMessage", {
      chat_id: m.chatId,
      text: m.text,
      ...(m.parseMode ? { parse_mode: m.parseMode } : {}),
      link_preview_options: { is_disabled: true },
    });
  };
}

/**
 * The secret Telegram sends back in `X-Telegram-Bot-Api-Secret-Token` on every
 * webhook call. Derived from the bot token, so there's no second secret to set.
 */
export async function webhookSecret(botToken: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`ski-webhook:${botToken}`));
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 48);
}

/** Constant-time string comparison for secrets. */
export function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
