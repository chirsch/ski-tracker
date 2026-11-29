# T1: Supabase project and shared access schema
**Wave 1 · Depends on: nothing · Needs Chris to approve creating the project**

## Scope
- Create a Supabase project named `shared-apps` (or a name Chris picks), on the Free plan in region `us-east-1`. **Don't create it until Chris has approved.**
- Write a migration for the shared access model described in PLAN.md → "Shared access model":
  - `public.apps`, `public.app_members`, `public.app_invites`
  - `public.has_app_access(p_app, p_min_role)`, security definer, `set search_path = ''`
  - An invite-claim trigger on `auth.users` and a `public.claim_invites()` RPC
  - RLS policies on all three tables
  - Seed `apps` with `('ski','Ski Tracker')`
- Auth settings: email magic link on. Site URL and redirect URLs are set for localhost and the Vercel domains (update them after T11).
- Make Chris (by his auth user, once he has signed in) the `owner` of `ski`. This can be done through an invite row created ahead of time.
- Document in `docs/supabase.md` how a **future app** joins this project: add an `apps` row, create its own schema, and use `has_app_access('<app>')` in its policies.

## Acceptance
- [ ] The migration applies cleanly on a fresh project
- [ ] SQL tests (pgTAP or plain SQL scripts in `supabase/tests/`) prove that a user with no membership can read nothing, a member can read, and only an admin can manage members
- [ ] Supabase security advisors show no errors
