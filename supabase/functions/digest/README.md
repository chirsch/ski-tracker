# `digest` Edge Function: the morning digest email

Opt-in. Migration `20261221000000_ski_digest.sql` adds `ski.digest_settings`
and the cron job; members turn it on at `/alerts#digest`.

## How a digest goes out

1. Every hour at :20 (`ski-digest`) pg_cron runs `ski.run_digest()`. It calls
   this function only when `ski.digests_due()` lists someone: digest on, still
   a ski member, today (Eastern) is one of their days, and it's their hour or
   up to 2 hours after it, with nothing sent yet today.
2. The function claims them (`ski.claim_due_digests`), which records today as
   sent first so an overlapping run can't double-send. The mountains are the
   member's pick, or the ones they follow.
3. It loads `ski.latest_conditions`, the newest base and summit forecasts (at
   most 12 hours old) and `ski.active_weather_alerts` once for everyone, scores
   today with the shared go-day score (`@ski/core` `goDayWeek`), and builds each
   email (`digest.ts`, pure and snapshot-tested).
4. With "skip quiet days" on (default), a day with nothing open, no new snow
   and under 1" forecast over the next 3 days sends nothing.
5. Resend sends it. A failure is released (`ski.release_digest`) so the next
   hourly run retries, until the 2-hour window closes.

The unsubscribe link (`/unsubscribe/digest?token=…`) turns off the digest
only. The page calls this function with `{"task": "unsubscribe"}`; opening the
link changes nothing until the button is pressed.

The Alerts page's "Send me today's now" calls `{"task": "test"}` with the
member's JWT: today's digest, sent even on a quiet or unpicked day, and not
counted as the day's email.

## Deploy

Uses the notify function's secrets (`RESEND_API_KEY`, `ALERTS_FROM`, optional
`SITE_URL`), and the Vault secrets `ski_project_url` / `ski_ingest_secret` for
the cron call.

```sh
supabase functions deploy digest --no-verify-jwt
```

`--no-verify-jwt` because the cron call and the unsubscribe page don't carry a
user JWT; the function checks the cron secret, the user JWT or the token itself.

## Tests

`pnpm vitest run supabase/functions/digest` (builder, quiet rule, send flow,
snapshot of the email). `supabase/tests/ski_digest_test.sql` covers RLS,
grants, who is due, claiming, release and unsubscribe.
`deno check --config supabase/functions/digest/deno.json supabase/functions/digest/index.ts`
type-checks the entry point.
