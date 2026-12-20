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

## Setup (Linux / Proxmox LXC)

The same script can run on a Linux box at home, so no window pops up on a
desktop. It must go out through the **same home internet connection**: a VPN
or hosting provider IP looks like a datacenter to Cloudflare. The browser is
still a normal, visible Chromium; it just draws into a virtual screen (Xvfb)
instead of a monitor. Nothing about it is disguised.

Files in `linux/`: `install.sh` (setup), `ski-collector.service` +
`ski-collector.timer` (hourly at :05), `ski-collector.env.example`, and
`run-once.sh` (a manual run with output in the terminal).

1. Create the container on the Proxmox host (Debian 12 template; adjust the
   ID and storage to yours):

   ```sh
   pct create 116 local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst \
     --hostname ski-collector --unprivileged 1 --features keyctl=1,nesting=1 \
     --cores 2 --memory 1536 --swap 512 --rootfs local-lvm:8 \
     --net0 name=eth0,bridge=vmbr0,ip=dhcp --timezone America/New_York \
     --onboot 1 --start 1
   pct enter 116
   ```

2. Inside the container, as root:

   ```sh
   apt-get update && apt-get install -y curl
   curl -fsSLO https://raw.githubusercontent.com/chirsch/ski-tracker/main/tools/collector/linux/install.sh
   less install.sh   # read it first
   bash install.sh
   ```

   It installs Node 24 (official build, checksum checked), Xvfb, a `ski`
   system user, the repo at `/opt/ski-tracker`, Chromium and the systemd
   units. It's safe to re-run. It does **not** start the hourly timer.

3. Put the secrets in `/etc/ski-collector.env` (root only, mode 600):
   `SKI_INGEST_URL`, `SKI_INGEST_SECRET` and, optionally, `KUMA_PUSH_URL`.

4. Test before switching anything off:

   ```sh
   bash /opt/ski-tracker/tools/collector/linux/run-once.sh gore whiteface belleayre stowe killington loon stratton
   ```

   Every line should show a normal result with HTTP 200. If the ORDA sites
   (gore, whiteface, belleayre) show `challenge`, stop there and keep the
   Windows task; don't add anything to get past it.

5. Cut over at about :30 past the hour so neither machine is mid-run:
   disable the Windows task (`Disable-ScheduledTask -TaskName "SkiTracker Collector"`),
   then on the container `systemctl enable --now ski-collector.timer`.

Day to day:

- `systemctl list-timers ski-collector.timer`: next run
- `journalctl -u ski-collector -n 50 --no-pager`: recent runs (also in `collector.log`)
- Pause: `systemctl stop ski-collector.timer`; resume: `systemctl start ski-collector.timer`.
  Pause until a set time: `systemctl stop ski-collector.timer && systemd-run --on-calendar="00:00" systemctl start ski-collector.timer`
- Update: `bash /opt/ski-tracker/tools/collector/linux/install.sh` again (pulls `main`, keeps the env file).
- Roll back: `systemctl disable --now ski-collector.timer`, then re-enable the Windows task.

Monitoring: the app's stale-data health alert fires after 6 daytime hours
with no successful run. For a faster signal, add an Uptime Kuma **Push**
monitor (heartbeat interval about 70 minutes) and put its URL in
`KUMA_PUSH_URL`; the service pings it after each run that exits cleanly. A
mountain that fails inside a run (a challenge, say) doesn't stop the ping,
so per-mountain problems still come from the health alert.

## Capturing pages for a new parser

`indy-capture.mjs` loads a list of pages the way the collector does and writes
`/tmp/indy-capture.tgz`: each page's HTML, the JSON/XHR responses it loaded, and
a summary. It sends nothing to Supabase. Edit the `sites` list for other
mountains, then run it on the collector box:

```sh
runuser -u ski -- env HOME=/home/ski /usr/bin/xvfb-run --auto-servernum /usr/local/bin/node indy-capture.mjs [slug ...]
```
