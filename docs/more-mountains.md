# More mountains (T25, #44): spike findings

Status: Chris picked the **Vail (Epic)** group on 2026-11-29. The `vail` adapter, the
seed migration and the collector changes are in the T25 pull request.

## Candidates by platform

Most Northeast resorts run on a few shared platforms, so one adapter per platform
covers several mountains. The platforms and feed URLs below come from the
open-source Liftie project (`liftie@4.4.2` resort files). Only the Vail rows have
been checked live (in a browser on Chris's computer, 2026-11-29); the others are
still Liftie's word and may be out of date.

| Platform | Mountains | Data source | Checked |
| --- | --- | --- | --- |
| **Vail (Epic)** | Hunter (NY), Stowe, Okemo, Mount Snow (VT), Attitash, Wildcat, Mount Sunapee (NH) | Two HTML pages with JSON in inline scripts (below) | Yes, all 7 |
| Powdr | Killington, Pico (VT) | JSON: `api.killington.com/api/v1/dor/drupal/lifts`, `api.picomountain.com` | No |
| Boyne | Loon (NH), Sunday River, Sugarloaf (ME) | JSON: `apim-marketing-001.azure-api.net/FeedService/v1/Feed/...?resortName=<code>` | No |
| Alterra (ex-Intrawest) | Stratton, Sugarbush (VT) | JSON: `mtnpowder.com/feed/<id>/...` (may be retired) | No |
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

## Not done yet

- The admin page's Add mountain form has no field for extra pages, so a new Vail
  mountain added there needs `conditions_extra_urls` set in SQL.
- The other platforms above.
