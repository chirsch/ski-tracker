# Ski Tracker: agent guide

Read `PLAN.md` for the design. Each task has a brief in `docs/tasks/Txx-*.md` and a matching GitHub issue.

## Picking up a task

1. Pick an open issue whose dependencies (listed in the brief and the issue) are closed. The issues are labelled by wave.
2. Work on a branch named `tNN-short-name`, for example `t3-orda-parser`.
3. Stay inside the task's scope. If you find work that belongs to another task, note it on that task's issue instead of doing it.
4. Open a PR that says `Closes #<issue>`, and tick the acceptance criteria in the PR body.

## Conventions

- TypeScript strict everywhere. Use pnpm.
- The Next.js app is at the repo root (`app/`, `lib/`, `components/`). Supabase lives in `supabase/` (`migrations/`, `functions/`, `seed.sql`).
- Shared parsing and normalization code goes in `packages/core/` (plain TS with no Node-only APIs) so that the Deno Edge Function and the Next.js app can both import it.
- Every schema change is a migration in `supabase/migrations/`. Don't edit the database by hand.
- RLS is on for every table. Reads in `ski.*` require `public.has_app_access('ski')`. The service role key is only used in Edge Functions and is never sent to the browser.
- Tests use Vitest. Parsers are tested against HTML fixtures in `packages/core/fixtures/`.
- Cloud agent containers can't reach the resort websites. Use the fixtures, and don't try to work around the network block.
- Never commit secrets. Use `.env.local` (gitignored) and `.env.example`.
