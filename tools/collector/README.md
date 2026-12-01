# Home collector

The ORDA resort sites (Belleayre, Whiteface, Gore) answer Supabase's datacenter IPs with a
Cloudflare challenge, so the `ingest` Edge Function can't fetch them. A normal,
visible browser on a home connection gets the page with no challenge (tested
2026-11-29 on Chris's Windows PC; headless Chromium was refused).

This folder runs that browser once an hour. For each active mountain it:

1. asks `ingest` for the list of pages (`{"task": "targets"}`);
2. opens the page in a visible window with the browser's own user agent (Vail
   mountains have two pages, terrain and snow report, loaded one after the
   other and sent together; Boyne mountains (Loon, Sunday River, Sugarloaf)
   load the resort's own JSON report URL, and Stratton and Sugarbush are sent
   after their report widget renders);
3. sends the HTML to `ingest` (`{"task": "push", "slug", "html", "http_status"}`),
   which parses, dedups, archives and logs it exactly like a fetched page.

One load per page per hour, 10 s apart. It never tries to get past a bot check:
if a challenge doesn't clear on its own within 20 s, it reports the run as an
error (`collector: challenge: ...`) and moves on. Weather still comes from the
hourly Supabase cron (`{"conditions": false}`).

## Setup (Windows, Node 23.6+)

```powershell
cd tools\collector
npm install
npx playwright install chromium   # or set SKI_BROWSER=msedge to use Edge
copy .env.example .env            # then fill in the URL and secret
node collect.ts                   # one run now; check collector.log
.\install-task.ps1                # hourly, while you're logged in
```

`SKI_INGEST_SECRET` is the `ski_ingest_secret` value in Supabase Vault
(Dashboard → Project Settings → Vault). `.env` is gitignored; keep it that way.

The task runs only while you're logged in, and skips hours when the PC is
asleep. Runs that are missed are not caught up. Logs go to `collector.log`
(rotated at 1 MB).

`node collect.ts gore` runs one mountain.
