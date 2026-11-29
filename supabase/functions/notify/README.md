# `notify` Edge Function: snow alerts

Sends alerts by email (Resend) and Telegram. Migration
`20261129080000_ski_alerts.sql` adds the tables and the cron job.

## How an alert travels

1. Every 15 minutes (`ski-alerts`, at :12, :27, :42, :57) pg_cron runs
   `ski.run_alerts()`.
2. `ski.detect_alerts()` reads the newest summit forecast (`ski.forecasts`, at
   most 3 hours old) and the newest resort report (`ski.condition_snapshots`)
   for each active mountain, and keeps one `ski.alert_events` row per storm or
   powder morning:
   - **storm**: a run of forecast days with at least 1 in each, starting within
     3 days. The row is updated as the forecast moves, so it stays one storm.
   - **powder**: today's report says at least 1 in in the past 24 hours.
3. It queues `ski.alert_deliveries`, one per follower (`ski.follows`, ski
   members only) per enabled channel (`ski.alert_channels`), when the user's
   threshold (`ski.alert_settings`, default 6 in storm / 4 in powder) is met
   and they haven't been told, or a storm has grown 4 in since. With quiet
   hours on (default), alerts found 10 PM to 7 AM Eastern wait until 7 AM.
4. If anything is due, `ski.invoke_notify()` calls this function, which claims
   due rows (`ski.claim_due_deliveries`), sends one message per user and
   channel, and records the result (`ski.finish_deliveries`). A failed send
   retries after 15 and 30 minutes, then gives up. Anything 12 hours late is
   skipped.

## Other alert types

Another feature can reuse the sender without code changes here: insert a
`ski.alert_events` row with its own `kind` (lowercase, e.g. `trail_status`) and
put the text in `details`:

```json
{ "headline": "Gore: Rumor is now open", "lines": ["Groomed."], "path": "/m/gore" }
```

then insert `ski.alert_deliveries` rows (`event_id`, `user_id`, `channel_id`
of each enabled channel, `reason` `'new'`, `total_in` 0, `send_after` from
`ski.alert_send_after(now(), <user's quiet_hours>)`). The sender batches all of
a user's due rows into one message per channel.

## Scraper health alerts (admins)

Migration `20261129093500_ski_health_alerts.sql` adds `ski.check_health()`,
run every 15 minutes by cron job `ski-health`. It opens one
`ski.health_incidents` row per problem and mountain (no successful run for 6
operating hours, 7 AM to 9 PM local; the last 3 runs failed; or lifts_open /
trails_open went missing from the report), and queues one `health_problem`
message to every ski admin, then one `health_recovered` message when it clears.
Nothing more is sent while an incident stays open, and if it clears before the
problem message went out (quiet hours), neither is sent.

Health email goes to the admin's sign-in address even when their snow-alert
email is off (the channel row is made switched off, so snow alerts stay off);
Telegram too if connected. Admins turn them off on the Alerts page
(`alert_settings.health_enabled`). Those emails have no unsubscribe link,
since it wouldn't stop them. Like everything else here, nothing is sent until
`RESEND_API_KEY` and `ALERTS_FROM` are set.

## Calling it

```
POST {}                                    send due deliveries (x-ingest-secret)
POST {"task":"setup_telegram"}             set the bot's webhook to this function (x-ingest-secret)
POST (from Telegram)                       /start <code> links a chat, /stop switches it off
POST {"task":"test"}                       test message to the caller (a ski member's JWT)
POST {"task":"unsubscribe","token":"…"}    the email's unsubscribe link (via /unsubscribe on the site)
```

JWT verification is off (`supabase/config.jsonc`): cron and Telegram send no
user token. The cron secret is the same Vault `ski_ingest_secret` the ingest
function uses. Telegram's webhook is checked with
`X-Telegram-Bot-Api-Secret-Token`, which is derived from the bot token.

## Setup

1. Apply the migration (guarded on live; see `supabase/guard/README.md`).
2. Email: make a Resend account, add and verify a sending domain (DNS records
   at the registrar), and create an API key.
3. Telegram: message @BotFather, `/newbot`, and keep the token and username.
4. Function secrets (Dashboard → Edge Functions → Secrets):
   `RESEND_API_KEY`, `ALERTS_FROM` (e.g. `Ski Tracker <alerts@ski.hirschris.com>`),
   `TELEGRAM_BOT_TOKEN`, and optionally `SITE_URL` (default
   `https://ski.hirschris.com`).
5. Deploy: `supabase functions deploy notify --no-verify-jwt`.
6. Point the bot at the function: `select ski.invoke_notify('{"task":"setup_telegram"}');`
7. Vercel env: `TELEGRAM_BOT_USERNAME` (without @) shows the Connect Telegram button.

A channel that isn't set up yet is skipped (status `skipped`), not retried.

## Tests

`pnpm vitest run supabase/functions/notify` covers message text, batching and
the bot with fakes. `supabase/tests/ski_alerts_test.sql` covers detection, RLS,
claiming, Telegram linking and the cron job.
`npx deno check --config supabase/functions/notify/deno.json supabase/functions/notify/index.ts`
type-checks the entry point.
