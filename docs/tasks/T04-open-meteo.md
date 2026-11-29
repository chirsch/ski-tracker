# T4: Open-Meteo client
**Wave 1 · Depends on: nothing**

## Scope
- `packages/core/src/weather/openMeteo.ts`, built on `fetch` only so it runs in Deno and Node
- `getCurrentAndForecast({ lat, lon, elevationFt, timezone })` returns the current conditions plus a 7-day daily forecast, in °F, mph and inches
- Fetch both base and summit elevations using the `elevation` parameter, converting ft to m
- Map the WMO `weather_code` values to a label and an icon name
- Retry with backoff, and return a typed error

## Acceptance
- [ ] Unit tests use a recorded JSON response saved in fixtures (no live network in CI)
- [ ] The output fits the `weather_observations` and `forecasts` tables
