# NWS alert fixtures

Recorded from `https://api.weather.gov/alerts/active` on 2026-11-29 at about
07:52 UTC, from a browser on Chris's computer (cloud containers can't reach
api.weather.gov). Each feature is trimmed to the fields the client reads plus a
few for context (`geocode`, most `parameters`, `references` and long
descriptions were dropped); the values that are kept are verbatim.

| File | Query | What it covers |
|---|---|---|
| `none-whiteface.json` | `?point=44.3659,-73.9026` (Whiteface) | No alerts |
| `one-winter-weather-advisory.json` | `?zone=COZ010` (Gore Range, CO) | One winter alert; it ends 2026-11-29T12:00Z, so it doubles as the expired case |
| `multi-high-wind.json` | `?zone=TNZ018` (Smoky Mountains, TN) | A High Wind Warning plus the Watch it replaced (`expires` already past, `urgency: Past`) |
| `mixed-non-winter.json` | `?zone=TXZ436` (Galveston, TX) | Rip Current Statement (filtered out) and Wind Advisory |

None of the three NY mountains had an alert at the time.
