# More mountains (T25, #44): spike findings

Status: Chris picked the **Vail (Epic)** group on 2026-11-29. The `vail` adapter, the
seed migration and the collector changes are in the T25 pull request. On 2026-12-01
he added the seven Northeast **Ikon** mountains on the Powdr, Alterra and Boyne
platforms (adapters `powdr`, `alterra`, `boyne`; migration
`20261201060000_ski_ikon_mountains.sql`).

## Candidates by platform

Most Northeast resorts run on a few shared platforms, so one adapter per platform
covers several mountains. The platforms and feed URLs below come from the
open-source Liftie project (`liftie@4.4.2` resort files). The Vail rows (2026-11-29)
and the Ikon rows (2026-12-01) have been checked live in a browser on Chris's
computer; the others are still Liftie's word and may be out of date.

| Platform | Mountains | Data source | Checked |
| --- | --- | --- | --- |
| **Vail (Epic)** | Hunter (NY), Stowe, Okemo, Mount Snow (VT), Attitash, Wildcat, Mount Sunapee (NH) | Two HTML pages with JSON in inline scripts (below) | Yes, all 7 |
| **Powdr (Ikon)** | Killington, Pico (VT) | Server-rendered `/lifts-and-trails-status` page (below). Liftie's `api.killington.com` no longer answers | Yes, both |
| **Boyne (Ikon)** | Loon (NH), Sunday River, Sugarloaf (ME) | JSON on the resort's own domain: `/api/reportpal?resortName=<lm\|sr\|sl>&useReportPal=true` | Yes, all 3 |
| **Alterra (Ikon)** | Stratton, Sugarbush (VT) | A React widget (`v4.mtnfeed.com`) rendered into the mountain report page | Yes, both |
| Independent | Windham, Plattekill (NY), Jay Peak, Bolton Valley, Mad River Glen (VT), Cannon (NH) | A separate HTML page each | No |

Liftie only reads lift status, so whether the unchecked sources also have trails,
base depth and new snow is still open.

## Vail: what the pages hold

- **Terrain page** (`…/lift-and-terrain-status.aspx` or `…/terrain-and-lift-status.aspx`,
  it differs by site): `FR.TerrainStatusFeed = {...}` is assigned twice, an older copy
  with numeric lift statuses and a newer one with words (`Open`, `Closed`, `Hold`,
  `Scheduled`). `GroomingAreas[]` holds `Trails[]` (`Name`, `Difficulty` such as
  `Green`/`Blue`/`Black`/`DoubleBlack`/`TerrainPark`, `IsOpen`, `IsGroomed`) and
  `Lifts[]`; the top-level `Lifts[]` has every lift with `Type`, `OpenTime`, `CloseTime`.
- **Snow report page** (`…/snow-and-weather-report.aspx`; Mount Snow uses
  `…/weather-report.aspx`): `FR.snowReportData` has `BaseDepth`, `TwentyFourHourSnowfall`,
  `SevenDaySnowfall`, `CurrentSeason` (each `{Inches, Centimeters}` as strings),
  `OverallSnowConditions` and `LastUpdatedText` ("Updated November 28, 2026 at 2:25 PM EST").
  There is one base depth, not a range, so the adapter stores it as both min and max.
- No temperatures or wind: those come from Open-Meteo, as for every mountain.
- **Pre-season:** Attitash and Sunapee list no lifts or trails at all; Hunter lists
  lifts but no trails yet. Snow reports out of season still show last season's
  date (for example "Updated June 23, 2026"), with zeros.
- "Scheduled" lifts (due to open later in the day) count as closed.
- Mount Snow lists two different trails named "Ledge" (Blue and Black). Trail rows are
  keyed by name, so only one is kept.
- There's a `waitingroom.snow.com` queue on busy days (per Liftie). The collector
  treats anything without the data as a failed run.

### Server blocking

Not tested. All seven loaded normally in a visible browser on Chris's home connection,
with no challenge. Conditions currently come only from the home collector (the
Supabase cron is weather-only since ORDA blocked it), so the new mountains go
through the collector too. Whether a datacenter request would also work is unknown.

### Fixtures

`packages/core/fixtures/vail/<slug>-{terrain,snow}-20261129.html`, fetched in that
browser on 2026-11-29 and trimmed to the page title and the `FR.*` data scripts
(the full pages are about 400 KB each). Stowe is open; the rest are closed or
pre-season.

## Ikon: what the pages hold (checked 2026-12-01)

- **Powdr** (`powdr`): `.dor-snow-report` has "Updated November 29, 2026 5:45 AM" and
  24 Hour / 48 Hour / 7 Day / Season cells; `.dor-bars-grid` has "Open Trails 8/155"
  (Killington labels its lift bar "Scheduled Lifts 3/19" before lifts turn, so only an
  "Open Lifts" bar counts as open); `#dorDashboard` has every lift under "All Lifts" and
  again per area, and trail cards with `data-difficulty`, `data-trail-status`,
  `data-type` (`alpine_trail`, `terrain_park_trail`, `uphill_trail`) and
  `trail-feature::groomed|snowmaking|glades` filters. No base depth, surface or
  temperatures. Pico shows Killington's snow report. Uphill routes are left out.
- **Alterra** (`alterra`): the raw feed needs a bearer token embedded in the page, so the
  adapter reads the DOM the collector sends after the widget renders. CSS-module class
  names carry a build hash, so selectors match the prefix (`Lift_lift__`,
  `TrailWidget_trail__`, `StatsWidget_statItem__`). The "Base" card has the depth,
  "Conditions", "Season Total" and "Last 24 Hour"; there's no 7-day number, and the
  page only says "Updated 5 minutes ago", so `report_updated_at` stays null. Sugarbush
  has no "Open Lifts" stat, so lifts are counted from rows. Trails under "Uphill Travel"
  are left out; Glades / Wooded Areas are kept as their own area.
- **Boyne** (`boyne`): the mountain report page calls one JSON endpoint; the collector
  opens it directly, so ingest gets Chromium's `<pre>`-wrapped view, which the adapter
  unwraps. Counts come from `currentConditions.resortwide` (it leaves out Nordic and
  uphill routes, so the trail list does too); snow numbers from the first
  `resortLocations` entry; `updated` is the report time.
- Fixtures: `packages/core/fixtures/{powdr,alterra,boyne}/<slug>-20261201.*`, captured in
  the browser on Chris's PC and trimmed (scripts, styles, icons and summer/pricing data
  removed). Killington had trails open; the rest were closed.
- Not added yet (same platforms, outside the Northeast): Snowshoe (WV, Alterra), Boyne
  Mountain and The Highlands (MI, Boyne), Tremblant (QC, Alterra), Blue Mountain (ON).
  Camelback, Blue Mountain PA, Granite Peak, Lutsen, Snowriver and Le Massif each need
  their own scraper.
- No webcams for the Ikon mountains yet.

## Indy: what the pages hold (checked 2026-12-20)

Chris asked for Indy Pass mountains on 2026-12-18 and the eight largest in New
England were added (migration `20261220000000_ski_indy_mountains.sql`). Pages were
captured on the collector box (CT 116) with `tools/collector/indy-capture.mjs`,
which loads pages the way the collector does and saves the HTML plus every JSON
response the page fetched, so a page's data feed is easy to spot.

- **propsnow** (Jay Peak, Waterville): the same report software on each resort's
  own subdomain. `dl.SnowReport-measure` pairs, `article.SnowReport-Lift`,
  trail sections titled by difficulty with a `pti-*` icon. Jay Peak's report date
  has no year; the adapter takes the year nearest the fetch time
  (`AdapterOptions.now`). Waterville shows only open counts, so totals come from
  the lists, and its surface rows are commented out.
- **bolton**: a hand-templated JSON endpoint; list items can begin with a stray
  comma, which `repairJson` drops before parsing.
- **burke**: server-rendered tables after "Lift Status", "Trail Map", "Glades",
  "Terrain Parks" headings; icons carry difficulty and status. No report time.
- **cannon**: Next.js `__NEXT_DATA__`; trails come in one list per area. A
  `toggleAllOverride<Area>` flag is read as "whole area closed" (a guess).
- **smuggs**: WordPress tables per mountain (Morse, Sterling, Madonna); uphill
  routes are skipped.
- **magic**: Wix `wix-warmup-data`. The trail collections only carry their first
  12 rows, so trails aren't listed and the trail total is null; the open count
  comes from the SnowReport record. Lift "open" is free text and was empty for
  every lift before opening day, so any non-blank value that isn't a "no" counts
  as open; check it once Magic opens.
- **lumiplan** (Saddleback): the JSON feed the resort's site reads. Only trails
  with `countInTotals` are listed (the rest are upper/lower halves).
  `FORECAST` (due later today) and `OUT_OF_PERIOD` read as closed.
- Not added: Indy's smaller New England and New York areas (Pats Peak, Ragged,
  Berkshire East, Greek Peak, West Mountain, Titus, Catamount and others).

## Not done yet

- The admin page's Add mountain form has no field for extra pages, so a new Vail
  mountain added there needs `conditions_extra_urls` set in SQL.
- The other platforms above.
