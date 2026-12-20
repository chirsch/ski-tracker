# Lift-line waits and crowd estimates

## Which mountains publish waits

Only some of the pages we already scrape carry a per-lift wait:

| Platform | Mountains | Field |
| --- | --- | --- |
| Vail (Epic) | Hunter, Stowe, Okemo, Mount Snow, Attitash, Wildcat, Sunapee | `FR.TerrainStatusFeed` lift `WaitTimeInMinutes` |
| Boyne | Loon, Sunday River, Sugarloaf | reportpal lift `skierWaitTime` |

The other 15 (ORDA, Powdr, Alterra, Indy) don't put waits on their websites.
Killington's and Vail's apps show waits, but only through private, signed-in
app APIs, which we don't use.

As of 2026-12-20 every value seen was null or 0 (fixtures and after-close
checks), so it is unconfirmed that these fields fill in while lifts run.

## How waits are stored

Adapters set `LiftReport.waitMinutes` (`waitMinutes()` in
`packages/core/src/adapters/numbers.ts`: 0-180, else null). Waits change every
fetch, so they are left out of `contentHash` (no new snapshot for a busier
line) and ingest appends them to `ski.lift_waits` on every run, one row per
open lift with a published wait (`liftWaitRows`). Closed and scheduled lifts
report 0 and are skipped.

The app reads the newest run's rows if they are under 75 minutes old
(`lib/lift-waits.ts`): the lift table gets a Wait column, and today's crowd
uses the average wait.

## Crowd estimate

`packages/core/src/crowd.ts`. Where there are no live waits (and for every day
after today) it is a guess, 0 to 1, banded Quiet / Moderate / Busy / Packed:

- Day of week: Saturday 0.7, Sunday 0.55, Friday 0.35, Monday 0.3, midweek 0.2.
- Holidays and school vacations replace that when higher: Christmas to New
  Year 0.85, MLK weekend 0.85, February vacation (Saturday before Presidents'
  Day to the Sunday after) 0.7 weekdays and 0.9 weekends, Thanksgiving weekend
  0.75, April vacation (Patriots' Day week) 0.45.
- New snow (reported 24h for today, the day before's forecast for later days,
  or snow falling that day): 6 in or more adds 0.2 midweek, 0.1 on busy days;
  3 in adds 0.08.
- Rain −0.15; high of 5°F or less −0.15, 15°F or less −0.07.
- Under 35% of trails open +0.08 (skiers bunch up).
- No trails open: no estimate.

Live waits band directly: under 3 min Quiet, under 8 Moderate, under 15 Busy,
else Packed. The detail page shows a Crowds row for the week; the list shows
today's band after the trail count ("· Busy", or "· Busy now" when live).
