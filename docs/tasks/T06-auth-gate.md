# T6: Auth and app access gate
**Wave 2 · Depends on: T0, T1**

## Scope
- `@supabase/ssr` clients for the server, the browser and middleware
- `/login` page with an email magic link, plus `/auth/callback`
- Middleware: routes need a session, and the user also needs `has_app_access('ski')` (checked with an RPC). Signed-in users without access go to `/no-access` ("ask Chris for an invite").
- After login, call `claim_invites()`
- A header with the user's email and a sign-out button

## Acceptance
- [ ] A user with no membership can't see any data, whether through the UI or the API (RLS handles the API)
- [ ] Playwright smoke test: an unauthenticated visit to `/` redirects to `/login`
