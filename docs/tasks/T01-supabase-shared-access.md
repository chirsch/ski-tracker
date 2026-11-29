# T1: Shared access schema in the `mixtionary` project
**Wave 1 · Depends on: nothing · Needs Chris to approve applying it to the live project**

The free plan was at its 2-project limit, so Chris chose to turn his existing **`mixtionary`** project (ref `advdcrhlosnajchgeoce`) into the shared project. Mixtionary keeps the `public` schema, and every other app gets its own schema.

## Done in PR (this task)
- `supabase/migrations/20261129000000_shared_app_access.sql`:
  - `apps`, `app_members`, `app_invites`, `has_app_access()`, `claim_invites()` and RLS
  - Seeds `mixtionary` and `ski`, and backfills the existing users as Mixtionary members
  - Makes `handle_new_user()` app-aware: only untagged or Mixtionary signups get a public profile
  - Makes `delete_account()` app-aware: a shared login is kept, and only Mixtionary's data is removed
- `supabase/tests/`: a stub of the Supabase auth schema plus SQL tests. Run them with `supabase/tests/run_local.sh` against any local Postgres.
- `docs/mixtionary-impact.md`: a handoff for a Mixtionary agent to check its app code

## Remaining
- [ ] Mixtionary review comes back clean, or its changes are made
- [ ] Chris approves applying to the live project. Do a dry run in `begin … rollback` first, then apply with `apply_migration`.
- [ ] Make Chris `owner` of `ski`. Insert the row directly using his user id. **Don't commit his email to this public repo.**
- [ ] Auth: add the Ski Tracker redirect URLs (localhost and Vercel), and make the email templates neutral if Chris agrees
- [ ] Data API: expose the `ski` schema (done in T2)
- [ ] Supabase security advisors show no new errors
