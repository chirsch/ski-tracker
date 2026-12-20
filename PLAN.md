# Ski Tracker: Build Plan

Track Northeast US ski mountains: lifts open, trails open, base depth, weather, forecast and (best effort) lift ticket prices. A dashboard lists all tracked mountains, and each mountain has a detail page with history. Data is collected hourly at first, then the cadence is reduced once we know when each mountain actually updates its report.

Task status lives in **GitHub Issues** (one issue per task, labelled by wave). This file is the design reference; the per-task briefs live in [`docs/tasks/`](docs/tasks/). Agents: read [`CLAUDE.md`](CLAUDE.md) first.

## Decisions

| Area | Decision |
|---|---|
| Frontend | Next.js (App Router, TypeScript), Tailwind, deployed on Vercel |
| Backend | Chris's existing **`mixtionary`** Supabase project (ref `advdcrhlosnajchgeoce`, us-east-1), turned into a **shared project**. The free plan's 2-project limit ruled out a new one. Mixtionary keeps `public`, and Ski Tracker uses `ski`. |
| Auth | Supabase Auth, email and password (Chris preferred this to magic links, 2026-11-29). Google sign-in can come later. |
| Access control | `public.apps` + `public.app_members` + RLS helper `public.has_app_access(app_id, min_role)`. Each app keeps its data in its own Postgres schema (this one is `ski`). |
| Scheduling | `pg_cron` + Supabase Edge Function, hourly. We don't use Vercel cron because the Hobby plan only allows daily jobs. |
| Weather & forecast | [Open-Meteo](https://open-meteo.com/), which is free and needs no key. We query at base and summit elevation. |
| Lifts, trails, snow | Scrape each mountain's conditions page with one adapter per site platform |
| Ticket prices | Best effort, and done as a spike first (see T10) |
| Budget | Free sources only. A paid API is considered only if a free route fails. |
| Users | Chris first, then a few friends by invite |

## Research findings (2026-11-28)

All three starting mountains are run by **ORDA** (NY Olympic Regional Development Authority). They share one WordPress platform and the same `orda-conditions` plugin, so **one parser covers all three**.

| Mountain | Conditions URL | Approx. lat, lon | Base / summit elev (ft, approx.) |
|---|---|---|---|
| Belleayre | https://www.belleayre.com/mountain/conditions/ | 42.1336, -74.5054 | 2025 / 3429 |
| Whiteface | https://whiteface.com/mountain/conditions/ | 44.3659, -73.9026 | 1220 / 4386 |
| Gore | https://goremountain.com/the-mountain/conditions/ (the `/mountain/conditions/` URL redirects here) | 43.6727, -74.0063 | 998 / 3600 |

The coordinates and elevations are from memory and need to be **verified in T2** before they're seeded.

The pages are server-rendered HTML. There is no JSON endpoint: `/wp-json/` has no conditions routes. The structure observed is:

- **Report time:** `.snow-report .last-update`, for example `9:00 AM , November 29, 2026` (Eastern time).
- **Summary:** `.snow-report` text includes `LIFTS 2 of 14`, `TRAILS 2 of 108`, `TEMPERATURE 45°F`.
- **Snow details:** `.report-box.snow-extra .extra-detail` holds `.label` / `.value` pairs. The labels are `Past 24 hrs:`, `Last 7 Days:`, `Base Depth:` (a range such as `6-12 in`) and `Season Total:`. Other boxes hold `BASE TEMP`, `SUMMIT TEMP`, `WIND`, and the primary and secondary `SURFACE CONDITIONS`.
- **Lifts:** `.lifts-report .lifts-row`, and each row has
  - `.data-type img[title]` → lift type (Quad, Gondola, Triple, Double, Surface Lift)
  - `.data-name` → name
  - `.data-icon img[title]` → `"<name> is open|closed|on hold"`
  - `.data-last` → hours, for example `09:00 AM - 04:00 PM`
- **Trails:** `.trails-report .trails-row` has the same layout. `.data-type` is the difficulty (Easier, More Difficult, Most Difficult, Expert, Glades, Cross Country), and `.data-last` holds feature icons (Groomed, Snowmaking, Moguls, and so on).
- **Pre-season:** Belleayre is not open yet. Its page shows lifts and hours but no snow numbers, so the parser must allow fields to be missing.

### Vail Resorts (Epic) mountains (T25, 2026-11-29)

Seven Northeast mountains run on Vail's site platform, and one `vail` adapter covers them. Each needs two pages: the lift and terrain status page (`FR.TerrainStatusFeed` JSON in an inline script) and the snow report page (`FR.snowReportData`). `ski.mountains.conditions_extra_urls` lists the second page. Details and the candidates on other platforms are in `docs/more-mountains.md`.

| Mountain | Terrain page | Snow report page | lat, lon | Base / summit elev (ft) |
|---|---|---|---|---|
| Hunter (NY) | huntermtn.com/…/lift-and-terrain-status | …/snow-and-weather-report.aspx | 42.2003, -74.2303 | 1600 / 3200 |
| Stowe (VT) | stowe.com/…/terrain-and-lift-status.aspx | …/snow-and-weather-report.aspx | 44.5319, -72.7875 | 1559 / 3719 |
| Okemo (VT) | okemo.com/…/lift-and-terrain-status.aspx | …/snow-and-weather-report.aspx | 43.4014, -72.7167 | 1134 / 3344 |
| Mount Snow (VT) | mountsnow.com/…/lift-and-terrain-status.aspx | …/weather-report.aspx | 42.9590, -72.9220 | 1900 / 3600 |
| Attitash (NH) | attitash.com/…/lift-and-terrain-status.aspx | …/snow-and-weather-report.aspx | 44.0822, -71.2297 | 600 / 2350 |
| Wildcat (NH) | skiwildcat.com/…/lift-and-terrain-status.aspx | …/snow-and-weather-report.aspx | 44.2631, -71.2383 | 1950 / 4062 |
| Mount Sunapee (NH) | mountsunapee.com/…/lift-and-terrain-status.aspx | …/snow-and-weather-report.aspx | 43.3306, -72.0800 | 1230 / 2743 |

All paths are under `/the-mountain/mountain-conditions/`. Coordinates and elevations are from each resort's Wikipedia infobox, checked 2026-11-29.

### Ikon Pass mountains (2026-12-01)

Seven Northeast Ikon mountains on three site platforms, one adapter each. Each has one page, and all are in the "Ikon Pass" dashboard group (`ski.mountain_groups`).

| Mountain | Adapter | Conditions page | lat, lon | Base / summit elev (ft) |
|---|---|---|---|---|
| Killington (VT) | `powdr` | killington.com/lifts-and-trails-status | 43.6260, -72.7980 | 1165 / 4241 |
| Pico (VT) | `powdr` | picomountain.com/lifts-and-trails-status | 43.6617, -72.8425 | 2000 / 3967 |
| Stratton (VT) | `alterra` | stratton.com/the-mountain/mountain-report | 43.1142, -72.9067 | 1872 / 3875 |
| Sugarbush (VT) | `alterra` | sugarbush.com/mountain/conditions | 44.1351, -72.8860 | 1483 / 4083 |
| Loon (NH) | `boyne` | loonmtn.com/api/reportpal?resortName=lm | 44.0361, -71.6217 | 860 / 3050 |
| Sunday River (ME) | `boyne` | sundayriver.com/api/reportpal?resortName=sr | 44.4734, -70.8569 | 800 / 3140 |
| Sugarloaf (ME) | `boyne` | sugarloaf.com/api/reportpal?resortName=sl | 45.0314, -70.3131 | 1417 / 4237 |

What each page holds and what's missing (no base depth on Powdr, no report time on Alterra) is in `docs/more-mountains.md`.

### Indy Pass mountains (2026-12-20)

Eight New England Indy mountains. Indy resorts run their own sites, so most have their own adapter (Jay Peak and Waterville share one). All are in the "Indy Pass" dashboard group, together with Belleayre, Whiteface and Gore, which are Indy "Allied" resorts for 2026-27.

| Mountain | Adapter | Conditions page | lat, lon | Base / summit elev (ft) |
|---|---|---|---|---|
| Jay Peak (VT) | `propsnow` | digital.jaypeakresort.com/conditions/snow-report/snow-report/ | 44.9294, -72.5322 | 1815 / 3862 |
| Smugglers' Notch (VT) | `smuggs` | smuggs.com/conditions/winter-report/ | 44.5728, -72.7761 | 1030 / 3640 |
| Bolton Valley (VT) | `bolton` | boltonvalley.com/wp-admin/admin-ajax.php?action=get_prop_conditions | 44.4216, -72.8495 | 1446 / 3150 |
| Burke (VT) | `burke` | skiburke.com/the-mountain/weather-conditions | 44.5708, -71.8932 | 1259 / 3270 |
| Magic Mountain (VT) | `magic` | magicmtn.com/snow-report | 43.1928, -72.7600 | 1350 / 2850 |
| Cannon (NH) | `cannon` | cannonmt.com/mountain-report | 44.1578, -71.6989 | 1850 / 4080 |
| Waterville Valley (NH) | `propsnow` | features.waterville.com/propsnow/ | 43.9653, -71.5278 | 1820 / 3840 |
| Saddleback (ME) | `lumiplan` | saddlebackapi.netlify.app/.netlify/functions/getAll | 44.9367, -70.5031 | 2120 / 4120 |
- **Ticket prices** are sold through an embedded **Accesso** ticketing widget (`orda-<mountain>.secure-cdn.na2.accessoticketing.com`) with date-based pricing. They are not on the WordPress page.
- **Network note:** Claude cloud containers **cannot reach these sites** (the proxy blocks them). Supabase Edge Functions and Chris's machine can. Parser development uses saved fixtures; see T3.

## Architecture

```
pg_cron (hourly) ──> Edge Function `ingest`
                       ├─ for each active mountain:
                       │    fetch conditions HTML ──> adapter (orda) ──> normalized report
                       │    fetch Open-Meteo (base + summit)
                       ├─ archive raw HTML to Storage bucket `ski-raw/<slug>/<ts>.html`
                       ├─ insert snapshot rows (only if the report changed, but always log the run)
                       └─ write scrape_runs row (status, duration, changed?, error)

Next.js (Vercel) ──supabase-js (user JWT)──> ski.* views, protected by RLS has_app_access('ski')
```

### Shared access model (public schema, used by every app)

- `public.apps (id text pk, name text, created_at)`. Seed it with `('ski', 'Ski Tracker')`.
- `public.app_members (app_id → apps, user_id → auth.users, role text check in ('owner','admin','member'), created_at, pk(app_id,user_id))`
- `public.app_invites (id, app_id, email citext, role, invited_by, created_at, accepted_at)`. A trigger on `auth.users` insert, plus a `claim_invites()` RPC on login, turns pending invites into memberships.
- `public.has_app_access(p_app text, p_min_role text default 'member') returns boolean`. It is `security definer` and `stable`, checks `auth.uid()`, and ranks the roles owner > admin > member.
- RLS on `app_members`: a user sees their own rows, and app admins see and manage the rows for their app.
- Anyone can sign up to the shared project. **Signing up grants nothing**; only membership does.

### `ski` schema

Every table has RLS on. Reads need `has_app_access('ski')`. Writes to the reference tables need `'admin'`. Ingestion uses the service role.

- `mountains`: id, slug, name, region, state, lat, lon, base_elev_ft, summit_elev_ft, timezone, conditions_url, tickets_url, adapter (`'orda'`), active, created_at
- `scrape_runs`: id, mountain_id, started_at, finished_at, status (`ok|error|unchanged`), http_status, report_updated_at, content_hash, raw_path, error
- `condition_snapshots`: id, mountain_id, run_id, observed_at, report_updated_at, lifts_open, lifts_total, trails_open, trails_total, base_depth_min_in, base_depth_max_in, new_snow_24h_in, new_snow_7d_in, season_total_in, base_temp_f, summit_temp_f, wind, surface_primary, surface_secondary
- `lift_status`: snapshot_id, name, type, status (`open|closed|hold`), hours
- `trail_status`: snapshot_id, name, difficulty, status, groomed bool, snowmaking bool, features text[]
- `weather_observations`: mountain_id, observed_at, elevation (`base|summit`), temp_f, feels_like_f, wind_mph, gust_mph, wind_dir, precip_in, snowfall_in, weather_code
- `forecasts`: mountain_id, fetched_at, elevation, forecast_date, hi_f, lo_f, snowfall_in, precip_prob, wind_max_mph, weather_code. Only the latest fetch is shown, but older ones are kept for comparison.
- `ticket_prices`: mountain_id, observed_at, ski_date, product (for example `adult_1day`), price_usd, source
- Views: `latest_conditions` (one row per mountain) and `daily_conditions` (one row per mountain per day, used for history charts)

## Tasks and waves

Tasks in the same wave can run **in parallel**. Each task's brief, with its acceptance criteria, is in `docs/tasks/`.

| ID | Task | Wave | Depends on | Needs Chris? |
|---|---|---|---|---|
| T0 (#1) | Repo scaffold: Next.js, Tailwind, lint/test, CI, Supabase CLI folder | 1 | none | no |
| T1 (#2) | Turn the `mixtionary` project into a shared project (shared access schema) | 1 | none | **yes: approve applying it to the live project** |
| T3 (#4) | ORDA conditions parser and fixtures | 1 | none | maybe: fixture capture |
| T4 (#5) | Open-Meteo client | 1 | none | no |
| T10 (#11) | Ticket price spike (Accesso) | 1 | none | no |
| T2 (#3) | `ski` schema, RLS, seed the 3 mountains | 2 | T1 | no |
| T6 (#7) | Auth and app access gate in Next.js | 2 | T0, T1 | no |
| T11 (#12) | Vercel project, env vars, preview deploys | 2 | T0, T1 | **yes: link the Vercel project** |
| T5 (#6) | `ingest` Edge Function and hourly pg_cron | 3 | T2, T3, T4 | no |
| T7 (#8) | Dashboard page | 3 | T2, T6 | no |
| T9 (#10) | Admin: manage mountains, invite friends | 3 | T2, T6 | no |
| T8 (#9) | Mountain detail page with history charts | 4 | T7 | no |
| T12 (#13) | Cadence review after about 2 weeks of data, then tune the schedule | 5 | T5 | yes: review |

Migrations for T2 can be written in parallel with T1, but they can only be **applied** after T1.

## Open items (with defaults chosen)

- **Supabase:** We reuse `mixtionary` (us-east-1, Free plan). Hourly ingestion also keeps it from pausing. The Mixtionary app code still needs reviewing; see `docs/mixtionary-impact.md`.
- **Email:** The built-in Supabase SMTP is rate-limited to a few emails an hour, which is fine for a few users. Add Resend later if needed.
- **Politeness:** Make one request per mountain per hour with an honest User-Agent, and back off on errors.
- **Retention:** Keep all snapshots. Delete the raw HTML archive after 60 days.
