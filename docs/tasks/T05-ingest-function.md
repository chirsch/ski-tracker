# T5: `ingest` Edge Function and hourly schedule
**Wave 3 · Depends on: T2, T3, T4**

## Scope
- `supabase/functions/ingest/index.ts` (Deno), which imports the adapters and the weather client from `packages/core`
- For each active mountain:
  1. Fetch `conditions_url` with UA `SkiTracker/0.1 (personal project)` and a 15s timeout
  2. Archive the raw HTML to `ski-raw/<slug>/<iso>.html`
  3. Parse it. If `contentHash` is unchanged since the last ok run, record the run as `unchanged`. Otherwise insert the snapshot, lift and trail rows.
  4. Fetch Open-Meteo for base and summit, and insert the observations and the forecast
  5. Write a `scrape_runs` row. One mountain failing must not stop the others.
- The function is invoked by `pg_cron` + `pg_net` every hour at minute 7 (`7 * * * *`) with a secret header. Reject any call without that header.
- A `pg_cron` job that deletes `ski-raw` objects older than 60 days
- Optional "archive only" mode (a query flag) so T3 can collect fixtures early

## Acceptance
- [ ] A manual invocation fills data for all 3 mountains
- [ ] The cron runs show up in `cron.job_run_details`, and `scrape_runs` gains about 3 rows an hour
- [ ] Unchanged reports don't create duplicate snapshots
