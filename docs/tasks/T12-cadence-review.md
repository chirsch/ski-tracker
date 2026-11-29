# T12: Cadence review
**Wave 5 · Depends on: T5 running for about 2 weeks**

## Scope
- Query `scrape_runs` and `condition_snapshots`: when does `report_updated_at` change at each mountain (hour of day, day of week)?
- Propose a per-mountain schedule (for example 6–10 AM hourly, then every 3h), store it in `ski.mountains.schedule`, and change the cron job to respect it
- Keep weather hourly, or reduce it to every 3h if that's enough

## Output
- `docs/cadence.md` with a chart or table, then a PR that applies the new schedule after Chris reviews it
