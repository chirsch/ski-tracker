# More mountains (T25, #44): spike findings

Status: candidates listed 2026-11-29. Chris's pick is pending.

Most Northeast resorts run on a few shared platforms, so one adapter per
platform covers several mountains. The platforms and feed URLs below come from
the open-source Liftie project (`liftie@4.4.2` resort files). They have not been
checked live yet: cloud containers can't reach resort sites, so each one gets
checked from Chris's computer before an adapter is built.

| Platform | Mountains | Data source (per Liftie) | Blocks servers? |
| --- | --- | --- | --- |
| Vail (Epic) | Hunter (NY), Stowe, Okemo, Mount Snow (VT), Attitash, Wildcat, Mount Sunapee (NH) | Conditions page embeds `FR.TerrainStatusFeed` JSON in a script. There's also a `waitingroom.snow.com` queue. | Unknown |
| Powdr | Killington, Pico (VT) | JSON: `api.killington.com/api/v1/dor/drupal/lifts`, `api.picomountain.com` | Unknown |
| Boyne | Loon (NH), Sunday River, Sugarloaf (ME) | JSON: `apim-marketing-001.azure-api.net/FeedService/v1/Feed/...?resortName=<code>` | Unknown |
| Alterra (ex-Intrawest) | Stratton, Sugarbush (VT) | JSON: `mtnpowder.com/feed/<id>/...` (may be retired) | Unknown |
| Independent | Windham, Plattekill (NY), Jay Peak, Bolton Valley, Mad River Glen (VT), Cannon (NH) | Separate HTML page for each | Unknown |

Liftie only reads lift status. Whether each source also has trails, base depth
and new snow is still to be checked when the fixtures are saved.

## Still to record for each chosen mountain

- The conditions URL and whether there's a JSON endpoint
- Whether it blocks a server request (if it does, the local collector fetches it)
- Verified lat/lon and base/summit elevations, for the seed migration
