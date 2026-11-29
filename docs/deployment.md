# Deployment (Vercel)

The Next.js app deploys to Vercel from this repository.

| Setting           | Value                                                                       |
| ----------------- | --------------------------------------------------------------------------- |
| Vercel team       | `hirschris`                                                                 |
| Vercel project    | `ski-tracker`, linked to `chirsch/ski-tracker`                              |
| Production branch | `main` (every merge to `main` deploys production)                           |
| Previews          | Every pushed branch and PR gets a preview deployment                        |
| Production URL    | https://ski.hirschris.com (also `ski-tracker-henna.vercel.app` and `ski-tracker-hirschris.vercel.app`) |
| Preview URLs      | `https://ski-tracker-git-<branch>-hirschris.vercel.app` and per-commit URLs |
| Framework / Node  | Next.js. Node follows `engines` in `package.json` (`>=22` resolves to the newest Vercel offers) |

`ski.hirschris.com` is a CNAME at the DNS host (GoDaddy) pointing to the target Vercel shows for the domain.

Preview deployments are behind Vercel Authentication (only members of the Vercel team can open them). The production URL is public; the app itself gates data behind Supabase login (T6).

## Environment variables

Set in the Vercel project for Production, Preview and Development:

| Key                             | Value                                                       |
| ------------------------------- | ----------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | `https://advdcrhlosnajchgeoce.supabase.co` (shared project) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | The project's **publishable** key (`sb_publishable_...`)    |

Both are browser-safe. **Never add the service role key (or any secret key) to Vercel.** It is only used by Supabase Edge Functions.

To pull them for local dev: `vercel env pull .env.local` (or copy `.env.example`).

## Supabase Auth redirect URLs

The shared Supabase project serves Mixtionary too, so **add to** the allow-list (Authentication > URL Configuration > Redirect URLs); never replace it, and leave the Site URL as Mixtionary's.

```
https://ski.hirschris.com/**
https://ski-tracker-*-hirschris.vercel.app/**
http://localhost:3000/**
```

Because the Site URL belongs to Mixtionary, every auth email the app sends (sign-up confirmation, password reset) must pass a redirect built from the current origin (`emailRedirectTo` / `redirectTo`, pointing at `<origin>/auth/callback`). The app does this in `lib/auth/actions.ts`. If the URL is not in the allow-list above, Supabase silently falls back to the Site URL and the user lands on Mixtionary.

Sign-in is email and password. A login is shared with Mixtionary, so an existing Mixtionary user signs in with their Mixtionary password, and changing it here changes it there too.
