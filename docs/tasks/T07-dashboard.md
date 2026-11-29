# T7: Dashboard
**Wave 3 · Depends on: T2, T6**

## Scope
- On `/`, show one card per mountain from `ski.latest_conditions`: lifts x/y, trails x/y, base depth range, 24h snow, current temp and weather icon, a mini 3-day forecast and the cheapest ticket price if known
- Show "Report updated <relative time>" and mark a report as stale after 24h
- Sort by trails open, by name or by new snow
- Works well on mobile

## Acceptance
- [ ] Renders correctly with the seed data and handles missing fields (pre-season)
- [ ] A Lighthouse check of the page passes at a reasonable level
