# T8: Mountain detail page
**Wave 4 · Depends on: T7**

## Scope
- `/m/[slug]`, showing:
  - Current conditions, plus lift and trail tables with status, difficulty and groomed flags
  - A 7-day forecast at base and summit
  - History charts from `ski.daily_conditions`: base depth, trails and lifts open, snowfall and temperature. Ranges: 7d, 30d, season, and the same period last season when that data exists.
  - Ticket price history, if any
- Pick a chart library such as Recharts and follow the repo's chart guidance

## Acceptance
- [ ] Charts handle gaps without drawing misleading lines through missing data
- [ ] The page works with only one day of data
