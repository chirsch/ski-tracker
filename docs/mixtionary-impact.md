# Handoff: Mixtionary's Supabase project is becoming a shared project

**For:** an agent working in the Mixtionary codebase
**From:** the Ski Tracker project (Chris), 2026-11-28
**Status:** The migration is written and tested against a local stub. It has **not** been applied to the live project (`mixtionary`, ref `advdcrhlosnajchgeoce`). Please review before it is applied.

## Summary

Chris's Supabase free plan is at its limit of 2 active projects. Instead of creating a new project, the Mixtionary project will also host other apps, starting with **Ski Tracker**. The setup works like this:

- **Mixtionary keeps the `public` schema exactly as it is.** No tables are moved or renamed, and none of Mixtionary's RLS policies change.
- Each new app gets its **own schema** (Ski Tracker uses `ski`).
- **All apps share one login system** (`auth.users`). Access to an app comes from a row in the new `public.app_members` table, not from simply having an account.
- A signup is tagged with its app through user metadata: `signUp` / `signInWithOtp({ options: { data: { app: 'ski' } } })`. **A signup with no tag counts as Mixtionary**, so Mixtionary's client should not need changes.

The migration file is attached alongside this note: `20261129000000_shared_app_access.sql`. It will live in the Ski Tracker repo at `supabase/migrations/`.

## What changes in the database

1. **New tables** (in `public`):
   - `apps`, seeded with `mixtionary` and `ski`
   - `app_members` (app_id, user_id, role owner/admin/member)
   - `app_invites`
   All three have RLS on. Members see their own rows, admins manage their own app, and `anon` has no access.
2. **New functions:** `has_app_access(app, min_role)`, `claim_invites()`, `app_role_rank(role)`, plus an internal trigger function on `app_invites`.
3. **Backfill:** every existing `profiles` row (4 users today) becomes an `app_members` row with app `mixtionary`.
4. **`handle_new_user()` is replaced.** Before, every new auth user got a `profiles` row. Now only untagged signups and signups with `app = 'mixtionary'` get a profile, plus a `mixtionary` membership. A Ski Tracker signup gets **no profile**. This matters because profiles are publicly readable, and people who never used Mixtionary shouldn't appear there.
5. **`delete_account()` is replaced.** Its signature and grants are unchanged.
   - **A Mixtionary-only user** gets exactly the old behavior: private drinks are deleted, search logs are anonymized, and then the `auth.users` row is deleted, so everything cascades.
   - **A user who also belongs to another app** goes through the same first two steps, but the login is **kept**. The function then applies the `ON DELETE` rule of every `public`-schema foreign key to `auth.users` by hand: CASCADE deletes the rows, SET NULL and SET DEFAULT update them. It also removes the user's `mixtionary` membership. So all Mixtionary data goes, while the login and the other apps' access stay.
   - `account_deletion_manifest()` is unchanged.

## Action items for the Mixtionary agent

Please check each item and report back with one of: OK, needs a change (what), or a question.

1. **Does any code assume every signed-in user has a `profiles` row?** Examples: a non-null `.single()` on profiles, a join that drops users without one, or onboarding that only shows when a profile exists.
   - The case to consider: someone signs up for Ski Tracker first, then signs in to Mixtionary with the same email. They will have **no profile**. Sign-in works because the login is shared, but `handle_new_user` doesn't run again.
   - If the code needs a profile, the suggested fix is an idempotent "ensure profile" step after sign-in: `insert into profiles (id) values (auth.uid()) on conflict do nothing`, done through an RPC or an upsert that RLS allows. Also add a `mixtionary` row to `app_members` (this needs an RPC, since only admins can insert members).
2. **Does the signup or sign-in code send user metadata with a key named `app`?** If it sends anything other than `'mixtionary'`, new users would stop getting profiles. (Today none of the 4 users have that key.)
3. **Account deletion flow:**
   - Confirm that the client still works when `delete_account()` returns but the session's user **still exists**. That happens for shared users. For example, after calling it, does the app sign out, and does anything break if `auth.users` still has the row?
   - The client deletes storage files through `account_deletion_manifest()`. Check that the order (files first, then `delete_account()`) still makes sense.
   - If the client calls the Auth Admin API or an Edge Function to delete the user instead of (or as well as) this RPC, flag it. That would delete the shared login and remove the user's access to other apps.
4. **Server code or Edge Functions that list or count all users** (admin dashboards, analytics, emails) would now include Ski Tracker users. Should they filter by `app_members.app_id = 'mixtionary'`?
5. **Auth settings that are shared** (Dashboard, Authentication):
   - **Email templates:** do they say "Mixtionary"? Ski Tracker magic-link emails will use the same templates. Is it acceptable to change them to neutral wording, or to use `{{ .RedirectTo }}` / `{{ .Data.app }}` to vary them by app?
   - **Site URL:** this stays Mixtionary's. Ski Tracker will add its localhost and Vercel URLs to **Redirect URLs** and always pass `emailRedirectTo`. Confirm that's fine.
   - **Custom SMTP, rate limits, enabled providers (Google and so on), and "Allow new signups":** note anything Ski Tracker should know.
6. **New schema exposure:** Ski Tracker will add `ski` to the Data API's exposed schemas. Mixtionary should be unaffected. Confirm the Mixtionary client never relies on a non-`public` default schema.
7. **Migrations ownership:** Mixtionary's migration history (13 migrations, the latest `drink_canon`) lives in this project. The shared-access and `ski` migrations will come from the Ski Tracker repo. Does Mixtionary run `supabase db push`, `db reset` or `db diff` from its repo in a way that would try to drop objects it doesn't know about? If it does, it should pull this migration into its own history, or ignore the `ski` schema.
8. **Future Mixtionary migrations** that add a table with a foreign key to `auth.users` need no change in `delete_account()`, because it reads the foreign keys dynamically. Please confirm there is **no `ON DELETE NO ACTION` or `RESTRICT` foreign key to `auth.users`** in `public`. Those would block a full delete and be skipped in the shared path. (None exist today.)
9. **`pg_cron`:** Ski Tracker will add an hourly job (through `pg_net`) and a daily cleanup job. Are there existing Mixtionary cron jobs whose names or timing could clash?

## What was verified so far

- A read-only inspection of the live project covered the tables, policies, functions, triggers, buckets, foreign keys to `auth.users` and the `profiles` columns.
- Local test (`supabase/tests/shared_app_access_test.sql` against a stub of the auth schema) checked these cases:
  - Backfill creates the existing users' memberships
  - An untagged signup gets a profile, and a ski-tagged signup doesn't
  - A non-member can't self-grant or read invites
  - Invite claiming works, and email matching ignores case
  - The membership visibility rules hold
  - Shared-user deletion keeps the login and ski access, and removes the profile and cascaded rows, private drinks and the mixtionary membership; SET NULL / SET DEFAULT columns are cleared
  - Mixtionary-only deletion still deletes the login
- **Not verified:** anything in the Mixtionary application code. That's what this handoff is for.
