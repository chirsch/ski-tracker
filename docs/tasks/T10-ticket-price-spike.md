# T10: Ticket price spike (research, timeboxed to 1 day)
**Wave 1 · Depends on: nothing**

The ORDA ticket pages embed an **Accesso** widget (`orda-<mountain>.secure-cdn.na2.accessoticketing.com`) with date-based pricing.

## Questions
- Does the widget call a JSON endpoint that returns prices by date without signing in? Record the request shape.
- Does that endpoint's terms or robots policy allow polite automated reads?
- Fallbacks: static "starting at" prices on the WordPress pages, or third-party aggregators (free only)

## Output
- `docs/ticket-prices.md` with findings and a recommendation: build it, use the fallback, or drop prices
- If the answer is "build", a follow-up issue with an adapter design
- Network note: you'll need Chris's machine (through the project thread) or an Edge Function to look at live traffic
