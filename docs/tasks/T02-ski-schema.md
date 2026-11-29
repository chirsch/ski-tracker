# T2: `ski` schema, RLS and seed data
**Wave 2 · Depends on: T1 (the migration can be written before T1 finishes)**

## Scope
- Write a migration that creates the `ski` schema and every table and view listed in PLAN.md → "`ski` schema"
- Indexes on `(mountain_id, observed_at desc)` for the time-series tables
- RLS: select with `has_app_access('ski')`. Insert, update and delete on `mountains` need `has_app_access('ski','admin')`. The time-series tables have no write policy, so only the service role can write.
- Expose the `ski` schema to the Data API (in `config.toml` and the dashboard setting)
- Seed the three mountains. **Verify the lat/lon and the base and summit elevations** against a reliable source before seeding (the values in PLAN.md are approximate).
- Storage bucket `ski-raw` (private)
- Generate TS types into `packages/core/src/db.types.ts`

## Acceptance
- [ ] The migration and seed apply cleanly
- [ ] A non-member gets 0 rows from `ski.mountains`, and a member gets 3
- [ ] The `latest_conditions` view returns one row per mountain once data exists
