# Ski Tracker

Tracks Northeast US ski mountain conditions: lifts and trails open, base depth, weather, forecast and (best effort) lift ticket prices. See [PLAN.md](PLAN.md) for the design, [CLAUDE.md](CLAUDE.md) for contributor rules and [docs/deployment.md](docs/deployment.md) for Vercel and Supabase Auth settings.

## Layout

| Path                          | What                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| `app/`, `components/`, `lib/` | Next.js app (App Router, TypeScript strict, Tailwind)                                   |
| `packages/core/`              | Shared parsing and normalization code (plain TS, no Node-only APIs), tested with Vitest |
| `packages/core/fixtures/`     | Saved HTML fixtures for parser tests                                                    |
| `supabase/`                   | Supabase CLI config, `migrations/`, `functions/`, `seed.sql`, SQL tests                 |

## Local setup

Requirements: Node 22+, pnpm 10 (`corepack enable` picks up the version in `package.json`), and Docker if you want a local Supabase stack.

```sh
pnpm install
cp .env.example .env.local   # fill in the Supabase URL and anon key
pnpm dev                     # http://localhost:3000
```

### Scripts

| Script           | Does                                                         |
| ---------------- | ------------------------------------------------------------ |
| `pnpm dev`       | Next.js dev server                                           |
| `pnpm build`     | Production build                                             |
| `pnpm lint`      | ESLint and a Prettier check (`pnpm format` fixes formatting) |
| `pnpm typecheck` | `tsc` for the app and every workspace package                |
| `pnpm test`      | Vitest in every workspace package                            |

### Supabase

The app uses the shared Supabase project (see PLAN.md). To run the stack locally:

```sh
pnpm dlx supabase start      # local Postgres, Auth and Studio
pnpm dlx supabase db reset   # apply supabase/migrations and seed.sql
```

Every schema change is a migration in `supabase/migrations/`. Never commit secrets: keep them in `.env.local`.

## CI

`.github/workflows/ci.yml` runs lint, typecheck, test and build on every pull request.
