# `ingest` Edge Function (T5)

Collects conditions and weather for every active mountain. pg_cron calls it at
minute 7 of every hour (`ski-ingest-hourly`), and once a day at 08:23 UTC to
prune old raw HTML (`ski-prune-raw-daily`). Both jobs go through
`ski.invoke_ingest()`, which sends the `x-ingest-secret` header read from Vault.

For each mountain, in parallel:

1. Fetch `conditions_url` (UA `SkiTracker/0.1 (personal project)`, 15 s timeout).
2. Parse it with the adapter named in `ski.mountains.adapter` (`packages/core`).
3. If its `contentHash` equals the last `ok` run's, log the run as `unchanged`.
   Otherwise archive the HTML to `ski-raw/<slug>/<time>.html` and write the
   snapshot, lifts and trails in one transaction (`ski.ingest_conditions`).
   The run's `changes` column says what moved, e.g. `{"lifts open 2 → 4"}`.
4. Fetch Open-Meteo for base and summit; insert the observation and forecasts.
   Alongside it, fetch the NWS alerts at the mountain's point
   (`api.weather.gov/alerts/active?point=…`, UA
   `SkiTracker/0.1 (https://ski.hirschris.com)`), keep the winter ones and
   sync them with `ski.sync_weather_alerts`: new alerts are added, ones that
   dropped out of the feed get `cleared_at`. A failed NWS call is logged as
   `alerts: …` and leaves the stored alerts alone. The site reads
   `ski.active_weather_alerts`.
5. Finish the `scrape_runs` row. A failing page or Open-Meteo call is logged on
   that mountain's run and never stops the others.

Only changed pages (and pages the parser rejects) are archived. Archiving every
fetch would be about 72 pages a day, which over the 60 days we keep is more
than the free plan's 1 GB of Storage, and that Storage is shared with Mixtionary.

## Calling it

```
POST /functions/v1/ingest                      all active mountains
POST /functions/v1/ingest?slug=gore            one mountain (repeatable)
POST /functions/v1/ingest?archive_only=1       save raw HTML only, write no rows
POST /functions/v1/ingest  {"task":"prune"}    delete ski-raw objects older than 60 days
POST /functions/v1/ingest  {"conditions":false} weather only (what the hourly cron sends)
POST /functions/v1/ingest  {"task":"targets"}  active mountains and their pages
POST /functions/v1/ingest  {"task":"push","slug":"gore","html":"...","http_status":200}
                                               a page the home collector fetched
```

## Conditions come from the home collector

The resort sites send Cloudflare's challenge to Supabase's IPs (every hourly run
on 2026-11-29 got HTTP 403, `cf-mitigated: challenge`). So since migration
`20261129050000` the hourly cron sends `{"conditions": false}` and only fetches
weather, and `tools/collector` on Chris's PC loads the pages in a real browser
and pushes them with `{"task":"push"}`. A pushed page goes through the same
parse, dedup, archive and `changes` steps and gets its own `scrape_runs` row; a
failed load (`"error": "challenge: ..."`) is logged as an error run. Pushes
don't fetch weather. Both need the ingest secret.

The admin page's Test scrape button (T9) uses a dry run instead:
`POST /functions/v1/ingest?mountain=<slug>&dry=1` with the admin's own JWT in
`Authorization` (via `supabase.functions.invoke`). The caller must pass
`public.has_app_access('ski', 'admin')`, checked with a client built from their
token. It fetches and parses that one mountain and writes nothing (no archive,
no run, no snapshot), returning the parsed report. 401 without a token, 403 for
a non-admin, 404 for an unknown slug.

Every other call needs `x-ingest-secret`. The function checks it against the Vault
secret `ski_ingest_secret` (`ski.ingest_secret_matches`), so there is no
function secret to keep in sync. JWT verification is off for this function
(`supabase/config.jsonc`), since pg_cron has no user token.

The easiest manual run is from the SQL editor: `select ski.invoke_ingest();`
then, a minute later, `select * from net._http_response order by created desc limit 1;`.

## Setup per environment

1. Apply `supabase/migrations/20261129030000_ski_ingest.sql` (guarded on live;
   see `supabase/guard/README.md`). It enables `pg_net` and schedules the jobs.
2. Create the two Vault secrets:
   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co', 'ski_project_url');
   select vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'ski_ingest_secret');
   ```
3. Make sure `ski` is in the project's exposed schemas (Dashboard → Project
   Settings → Data API). The function talks to `ski` through the Data API.
4. Deploy: `supabase functions deploy ingest --no-verify-jwt` from the repo root.
   The function imports `packages/core` through `deno.json`.

The function uses the auto-injected `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY` if set).

## Tests

`pnpm vitest run supabase/functions` runs `ingest.test.ts` against the ORDA and
Open-Meteo fixtures with an in-memory store. `supabase/tests/run_local.sh`
covers the SQL (RPC, grants, cron jobs, secret check) with stubbed
pg_cron, pg_net and Vault. `deno check --config supabase/functions/ingest/deno.json supabase/functions/ingest/index.ts`
type-checks the Deno entry point.
