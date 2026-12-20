# Guard: proving a migration doesn't touch Mixtionary

The live Supabase project is shared with Mixtionary, which owns `public` (see
PLAN.md and Mixtionary's `supabase/README.md`). Before applying a Ski Tracker
migration to live:

1. Run `supabase/tests/run_local.sh` (local Postgres, stubbed Supabase).
2. Build a rolled-back dry run and run it against live, through the Supabase
   MCP `execute_sql` or the SQL editor:

   ```sh
   supabase/guard/dry_run.sh supabase/migrations/<new files>.sql > dry_run.sql
   ```

   The script fingerprints everything outside `ski` (public tables, columns,
   constraints, indexes, policies, grants, functions, triggers, the triggers on
   `auth.users`, storage policies and buckets, default privileges, extensions,
   publications and every pg_cron job not named `ski-*`), applies the migration, and fingerprints it again. It
   raises an error listing the differences, so nothing can commit.
3. If the only changes listed are `schema ski added` and Ski Tracker's own buckets,
   apply the migration for real in the SQL editor. Anything else means the
   migration touches Mixtionary or shared objects, and it needs review first.

Don't run `supabase db push`, `db reset --linked` or `migration repair`
against the live project. Its migration history only has Mixtionary's
versions, and they don't match either repo.

First live run (2026-11-29, T2 migrations): 449 objects fingerprinted. The
only changes were `bucket ski-raw added` and `schema ski added`, and afterwards
neither existed on live.

T5 dry run (2026-11-29, `20261129030000_ski_ingest.sql`): 452 objects. The
only changes were `extension pg_net added` and `schema net added`, which the
ingest cron needs; Mixtionary's cron job was unchanged.

Follows dry run (2026-11-29, `20261129060000_ski_follows.sql`): 454 objects
before and after; changes outside ski: (none).

Ski days dry run (2026-11-29, `20261129070000_ski_days.sql`): 454 objects
before and after; changes outside ski: (none).

Trail follows dry run (2026-11-29, `20261129090000_ski_trail_follows.sql`,
before the alerts migration was live): 454 objects before and after; changes
outside ski: (none). A smoke test in the same run re-inserted each mountain's
newest trail list with one trail flipped and found exactly one change each.

Webcams dry run (2026-11-29, `20261129074200_ski_mountain_webcams.sql`): 454
objects before and after; changes outside ski: (none); 5 webcams seeded.

Forecast accuracy dry run (2026-11-29, `20261129073900_ski_forecast_accuracy.sql`):
454 objects before and after; changes outside ski: (none).

Health checks, local dry run (2026-11-29, `20261129093500_ski_health_alerts.sql`,
on top of all earlier migrations): changes outside ski: (none). The only shared
addition is the `ski-health` cron job, which the fingerprint leaves out like
every `ski-*` job.

Mountain groups dry run (2026-12-01, `20261201040000_ski_mountain_groups.sql`):
454 objects before and after; changes outside ski: (none); seeded ski3=3,
epic=7.

Vail webcams dry run (2026-12-01, `20261201050000_ski_vail_webcams.sql`, with
the webcams table already live): 454 objects before and after; changes outside
ski: (none); 31 webcams on 10 mountains.

Profiles dry run (2026-12-01, `20261201060000_ski_profiles.sql`): 454 objects
before and after; changes outside ski: (none).

Access requests dry run (2026-12-20, `20261220010000_ski_access_requests.sql`):
454 objects before and after; changes outside ski: (none).

Access request alerts dry run (2026-12-20, `20261220020000_ski_access_request_alerts.sql`):
454 objects before and after; changes outside ski: (none).
