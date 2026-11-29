# Ticket prices: research spike (T10)

Researched 2026-11-29 from Chris's computer (the built-in browser), because cloud containers can't reach the resort or Accesso hosts.

## Recommendation: build it, with a small polite adapter

The Accesso store behind all three ORDA mountains loads its price calendar from one JSON endpoint. That endpoint answered anonymously: no sign-in, cart, cookie or request token was needed. One request per mountain returns the adult 1-day price for every date in a range, which is all the `ticket_prices` table needs. The WordPress pages have no prices at all, so the "starting at" fallback doesn't exist.

Two things are still open and belong in the follow-up task, not here:

1. **Server-side access is untested.** Every successful call came from a browser page on an Accesso store origin. A call from a Supabase Edge Function sends no browser `Origin` and a different IP. The first step of the adapter task is a single test call from an Edge Function. If it is refused, drop prices rather than work around the block.
2. **Gore returned an error** (`750005 Error in GetMPCTCalendarExternal`) on 2026-11-29, both in the store's own calendar (it showed no prices) and on a direct call. Whiteface and Belleayre worked at the same time. This looks like a problem on Gore's side, so the adapter must treat `status: FAILED` as "no data this run", not as a crash.

## How the widget works

| Mountain | Store subdomain | `merchant_id` | 1-day lift ticket package `id` |
|---|---|---|---|
| Whiteface | `orda-whitefacelakeplacid` | 800 | 8186 |
| Gore | `orda-goremountainny` | 801 | 8176 |
| Belleayre | `orda-belleayreny` | 802 | 8075 |

Stores live at `https://<subdomain>.secure-cdn.na2.accessoticketing.com/`. The lift ticket flow is `packageList/keyword/lifttickets`, which redirects to `package-planner/LiftTickets`. The WordPress pages only embed `embed/accesso.js` from that subdomain and open the store with `?keyword=lifttickets`.

The customer type id for **Adult (Ages 20-64)** is `61` at all three. Other types seen: Teen 13-19, Junior 7-12, Senior 65-69, Senior 70+, Child 4-6 (their ids weren't captured).

The multi-day packages (2- to 5-day) are separate package ids. They weren't captured and aren't needed for v1.

### The price request

```
POST https://ecomm.api.na2.accessoticketing.com/api/request/getmpctcalendar
Content-Type: application/json;charset=utf-8
Accept: application/json
com-accessopassport-app-id: 1500
com-accessopassport-client: accesso63
com-accessopassport-language: en
com-accessopassport-merchant-id: <merchant_id>
```

```json
{
  "P": [{ "id": 8075, "CT": [{ "id": "61", "name": "Adult (Ages 20-64)", "qty": 1, "type": "61" }] }],
  "display_zero_capacity": "1",
  "start_date": "2026-12-01",
  "end_date": "2026-12-31",
  "request_type": "GetMPCTCalendar",
  "_version": "6.38.8",
  "application_id": "1500",
  "merchant_id": "802",
  "machine_id": "500",
  "agent_id": "5",
  "user_id": "5",
  "device": "desktop",
  "language": "en"
}
```

- The store itself also sends `request_token`, `cart_id`, `cart_key` and `session_id`. Leaving all four out still returned prices, so the adapter doesn't need to create a cart.
- Without the `com-accessopassport-*` headers the API answers `400 Bad Request`.
- The store asks for about five weeks at a time (`start_date` to `end_date`). A one-month range worked; longer ranges weren't tried.
- `_version` matches the store build (`6.38.8`). It may need bumping when Accesso ships a new store version; that is a likely breakage point.

### The response

```json
{ "SERVICE": { "status": "OK", "has_available_dates": "1", "DATES": { "D": [
  { "date": "2026-12-04", "available": "996",
    "PS": { "P": { "id": "8075", "CT": {
      "id": "61", "available": "996", "retail_amount": "129.00",
      "DYNAMIC_PRICING": { "id": "1060356", "qty": "1", "fee": "0.00", "tax": "0.00", "total_amount": "99.00" }
} } } } ] } } }
```

- `total_amount` is the **online price for that date** (dynamic: it changes by day of week, holidays and how far ahead you buy). This is the number the calendar shows.
- `retail_amount` is the **full window rate**, and it is the same every day ($144 at Whiteface, $129 at Belleayre). The store labels the gap as "Save 20%".
- `available` is remaining inventory for the date. It's a useful extra but isn't in the schema.
- Dates the mountain isn't selling are simply missing (Belleayre's calendar starts 2026-12-04, its planned opening).
- `PS.P` and `CT` came back as single objects (we asked for one package and one customer type), while `D` is an array. This looks like XML converted to JSON, where a one-item list often becomes an object. That wasn't tested, so the parser should accept either an object or an array at each level.
- Failure looks like `{"SERVICE":{"status":"FAILED","error_code":"750005","error_msg":"...","has_available_dates":"0"}}` with HTTP 200, so check `status`, not the HTTP code.
- Responses also echo `_client_ip` and `request_token`. Don't store those.

Sample prices seen (adult 1-day, online): Whiteface $86 midweek, $115 to $122 weekends, $130 holiday week; Belleayre $72 to $76 midweek, $99 to $122 weekends.

Fixtures (identifying fields removed): `packages/core/fixtures/accesso/whiteface-calendar-2026-11-29.json`, `belleayre-calendar-2026-11-29.json` and `gore-calendar-error-2026-11-29.json`.

## Terms and robots

- `robots.txt`: the Accesso API host returns 404 for it and the store host redirects it to an error page, so there is no robots policy either way. `belleayre.com/robots.txt` allows everything.
- The ORDA sites link only a privacy policy; no terms of use were found. accesso.com's Terms of Use cover accesso.com itself and forbid harvesting information about people, which this doesn't do. Nothing found explicitly covers the ticketing API.
- So: no rule found that forbids it, but the API is undocumented and private. Treat access as a courtesy. Keep it tiny, identify the client in `User-Agent`, and stop if asked or blocked.

Other observations: the Gore and Belleayre store links passed through a **Queue-it** waiting room (a `queueittoken` was added to the URL). It let the page straight through today, but on a big sale day it may hold store pages; the API call didn't go through it. The WordPress pages load an invisible reCAPTCHA for their forms, which doesn't affect the API.

## Fallbacks considered

- **Static "starting at" prices on the WordPress pages:** none exist. The lift ticket pages only say to buy online.
- **Third-party aggregators:** not pursued. Nothing free covers date-level ORDA prices that wouldn't itself be scraping the same store, and the direct source is simpler.
- **Drop prices:** the fallback if the Edge Function test is refused.

## Proposed adapter (follow-up issue #19)

- `packages/core/src/accesso/`: `buildCalendarRequest({ merchantId, packageId, customerTypeId, start, end })` and `parseCalendar(json) -> { ski_date, price_usd, retail_usd, available }[]`, tested against the fixtures above. It's plain TS so the Edge Function can import it.
- Config per mountain: add `accesso_merchant_id`, `accesso_package_id` (1-day) and `accesso_adult_ct_id` to `ski.mountains`, or a small `ticket_sources` table.
- Run **once a day** (not hourly), for the next 30 days only, one request per mountain, with a pause between mountains.
- Store `total_amount` as `price_usd` with `product = 'adult_1day'` and `source = 'accesso'`. Store `retail_amount` too, either as a second product `adult_1day_window` or a `retail_usd` column.
- On `status: FAILED`, non-200, or a parse failure, log it in `scrape_runs` and move on.
