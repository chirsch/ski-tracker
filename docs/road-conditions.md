# Road conditions spike (T24, #43)

Researched 2026-11-29. Pages were read in the built-in browser on Chris's computer, because the cloud container can't reach 511ny.org (proxy 403) and the 511NY pages render client-side.

## Recommendation

**Build, but only after Chris requests a 511NY key.** 511NY has a free, sanctioned JSON feed of traffic events and winter road conditions, which is exactly what a storm-day drive check needs. Access is not self-serve, though: you fill in a request form and NYSDOT reviews requests weekly. Per the brief, this spike stops here and asks Chris. No scraping of the 511NY map's internal endpoints as a workaround.

New England 511 (VT, NH, ME) is the opposite: open XML feeds with no key. That's useful for future Vermont mountains, but it doesn't cover any of the current three mountains.

## 511NY (NYSDOT)

### Source and access

- Developer page: <https://511ny.org/help/24> ("Requesting Access"). The older `/developers/doc` and `/developers/help` URLs now redirect to the home page.
- Feeds listed as available: traffic events (JSON), camera inventory (XML), **winter road conditions (JSON)** and message sign messages (JSON).
- **Key and sign-up:** you submit the "511NY Data Feed Request Form" (a Google Form linked from that page). The page says: "Access requests are reviewed and granted on a weekly basis." Approved requesters get access instructions and the API documentation. The request has to describe:
  - the intended use and the product that integrates it
  - the intended market and the benefit to the traveling public
  - any similar products
  - any third-party disseminators
- **Cost:** "There is no fee for access to the 511NY data feeds."
- Contact: the 511NY Program Manager, whose email is on that page.

### Terms (Developer Access Agreement, last updated 2026-09-18)

- Redistributing, repackaging and adding value are allowed.
- You can't change the substance of a report. You may change the presentation, but the meaning has to stay as NYSDOT published it.
- **You must show the published or last-updated time wherever the data appears.**
- Attribution is "powered by 511NY", with the 511NY logo and a link to 511NY.org. You can't use "511NY" in our own branding.
- You must keep NYSDOT informed of material changes, such as distribution plans or third parties.
- The data is provided as-is, and NYSDOT can stop the service or a specific use at any time. You should pass the disclaimer on to users.
- A private app for Chris and a few friends seems to fit "providing 511NY information to end users". That's my reading, not something NYSDOT has confirmed.

### Rate limits and Edge Function use

- **Unknown until approved.** The 511NY docs only reach you after approval.
- 511NY runs on the same 511 platform as 511WI, which also has the `/developers/help/api/...` page layout and the same endpoint names. 511WI documents: "Throttling is enabled. Ten calls every 60 seconds." Expect something similar.
- The calls are plain GET requests with `?key=` and no browser session, so an Edge Function should work. But the ORDA Cloudflare 403 showed that you can't assume a datacenter IP will be allowed. **The first build step must be a one-call probe from an Edge Function.** If it's refused, stop and don't work around it.

### Expected payload (inferred from 511WI, same platform; verify against the 511NY docs once approved)

`GET https://511ny.org/api/getwinterroadconditions?key={key}&format=json`

```json
{
  "Condition": "sample string 1",
  "AreaName": "sample string 2",
  "LocationDescription": "sample string 3",
  "RoadwayName": "sample string 4",
  "Polyline": "sample string 5",
  "LastUpdated": 1
}
```

- `Polyline` is a Google encoded polyline of the segment.
- `LastUpdated` is Unix time.
- The vocabulary of `Condition` values isn't documented publicly. Capture it from the first real responses.

`GET https://511ny.org/api/getevents?key={key}&format=json` returns an array of events. The useful fields are:

- `ID`, `EventType` and `EventSubType`. `EventType` is one of `accidentsAndIncidents`, `roadwork`, `specialEvents`, `closures`, `transitMode`, `generalInfo` or `winterDrivingIndex`.
- `RoadwayName`, `DirectionOfTravel`, `Description`, `Location`, `LanesAffected`, `LanesStatus`, `Severity`, `RegionName` and `CountyName`.
- `Latitude` and `Longitude` as decimal numbers.
- `StartDate`, `PlannedEndDate` and `LastUpdated`, all in the format `dd/MM/yyyy HH:mm:ss`.
- `MapEncodedPolyline`, which is only set for `winterDrivingIndex`.

There's no real sample payload yet. One can only be recorded after a key is issued, as a fixture in `packages/core/fixtures/`.

### Filtering by area

Neither endpoint takes an area or bbox parameter (on 511WI; to confirm for NY). Both return the whole state, so filtering happens on our side, in a pure function in `packages/core/`:

- **Events:** keep events whose `Latitude`/`Longitude` falls within a radius of each mountain's access route, or whose `RoadwayName` is on that mountain's allowlist. For closures, require both.
- **Winter roads:** decode `Polyline` and keep segments within about 2 km of the route corridor, or match on `RoadwayName` plus `AreaName`.

Suggested access routes per mountain (from `ski.mountains` coordinates; Chris may want different approaches):

| Mountain | Coordinates | Roads |
|---|---|---|
| Belleayre | 42.1422, -74.5108 | I-87 (Thruway) to Kingston, NY-28 from Kingston to Highmount |
| Whiteface | 44.3581, -73.8643 | I-87 (Northway) exits 30–34, NY-73 (Keene/Lake Placid), NY-9N, NY-86 (Wilmington) |
| Gore | 43.6722, -74.0069 | I-87 (Northway) exit 23, NY-9 / NY-28 through Warrensburg to North Creek |

The mountain-to-route list would be a small table, `ski.mountain_routes(mountain_id, roadway, corridor polyline or bbox)`, so that new mountains can add their own routes.

## New England 511 (VT, NH, ME), for future mountains

- Developer portal: <https://nec-por.ne-compass.com/DeveloperPortal> (linked from newengland511.org).
- **No key and no sign-up.** The portal says using the data counts as accepting its Terms and Conditions and Data Sharing principles.
- Feeds are per state, as XML in a C2C schema (`.../NEC.XmlDataPortal/api/c2c?networks=Vermont&dataTypes=...`). The data types are incidents, lane closures, DMS messages, environment sensors (RWIS), traffic conditions, travel times, network geometry and a Waze-format incident feed.
- **There's no "winter road conditions" layer like 511NY's.** The closest substitutes are the RWIS `essData` and incidents.
- Terms:
  - The data may be used, reproduced and redistributed.
  - You must "Clearly acknowledge Tri-State as the provider of the Data".
  - You can't use their logos and can't misrepresent the data.
  - The data can be revoked at any time.
- I loaded the Vermont incidents feed live. Each incident has `desc`, `roadway`, `county`, `city`, `severity`, `type`, `lastUpdatedTimestamp`, and `lat`/`lon` stored as integer microdegrees (for example `43513494` means 43.513494).
- Not tested from an Edge Function.
- The VTrans ArcGIS `511lookup` service is only a route and milepoint lookup, not a live feed.

## Next steps

1. **Chris:** decide whether to request 511NY access. If yes, Chris fills in and submits the Feed Request Form himself. Suggested description: "Personal ski-trip planner for a handful of friends showing road closures and winter conditions on access roads to Belleayre, Whiteface and Gore; attribution 'powered by 511NY'; no third-party redistribution." Then wait for the weekly review.
2. Once a key arrives, store it as an Edge Function secret (never in the repo), run the one-call probe, and record fixtures.
3. Then open the build issue: an hourly Edge Function, `ski.road_events` and `ski.road_conditions` snapshots, a route-corridor filter in `packages/core/`, and a "Roads" card on the mountain page that shows "powered by 511NY" and the last-updated time.
