# T11: Vercel deployment
**Wave 2 · Depends on: T0, T1 · Needs Chris to link the Vercel project**

## Scope
- A Vercel project linked to `chirsch/ski-tracker`, with preview deploys on PRs
- Environment variables: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable key). **Never the service role key.**
- Add the production and preview URLs to the Supabase Auth redirect allow-list

## Acceptance
- [ ] The production URL serves the app, and magic-link login works end to end
