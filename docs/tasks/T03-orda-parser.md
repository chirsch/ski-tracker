# T3: ORDA conditions parser
**Wave 1 · Depends on: nothing**

All three mountains use the ORDA WordPress `orda-conditions` plugin. Build a pure function:

```ts
parseOrdaConditions(html: string, opts: { timezone: string }): ConditionsReport
```

## Scope
- Put it in `packages/core/src/adapters/orda.ts`. Use a parser that works in both Deno and Node, such as `linkedom` or `deno-dom` behind a small wrapper. Don't use `cheerio` if it can't run in a Deno Edge Function.
- Define a normalized `ConditionsReport` type in `packages/core/src/types.ts`. It must cover every field of `condition_snapshots`, plus the lift and trail arrays.
- The selectors and labels are documented in PLAN.md → "Research findings". Parse base depth ranges such as `6-12 in` into min and max values, and convert report times to UTC.
- Every snow field must be allowed to be missing (pre-season pages have none).
- Add an adapter registry, `adapters[mountain.adapter]`, so that new site platforms can be added later.
- A `contentHash(report)` function that ignores volatile bits, so ingestion can skip unchanged reports.

## Fixtures
Cloud containers can't reach the resort sites. To get fixtures, either:
1. Ask Chris (through the project thread) to save the conditions pages from his machine. The thread can capture them with the browser on his computer; or
2. Deploy the T5 Edge Function early in "archive only" mode and download the HTML from the `ski-raw` bucket.

You need at least: Whiteface (open), Gore (open) and Belleayre (pre-season). Save them as `packages/core/fixtures/orda/<slug>-<yyyymmdd>.html`.

## Acceptance
- [ ] Vitest tests against each fixture check the lift and trail counts, base depth, report time and per-lift status
- [ ] The pre-season fixture parses without errors and leaves the snow fields null
