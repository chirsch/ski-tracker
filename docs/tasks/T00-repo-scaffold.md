# T0: Repo scaffold
**Wave 1 · Depends on: nothing**

Set up the base project that the other tasks build on.

## Scope
- Next.js (latest stable, App Router, TS strict) at the repo root, plus Tailwind and a basic layout
- pnpm workspace with `packages/core` (plain TS, Vitest set up)
- ESLint and Prettier. Scripts: `dev`, `build`, `lint`, `typecheck`, `test`
- `supabase/` folder from `supabase init` (config only, no migrations yet)
- `.env.example` with `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- A GitHub Actions workflow that runs lint, typecheck, test and build on PRs
- A README with local setup steps

## Acceptance
- [ ] `pnpm i && pnpm lint && pnpm typecheck && pnpm test && pnpm build` passes
- [ ] CI is green on the PR
