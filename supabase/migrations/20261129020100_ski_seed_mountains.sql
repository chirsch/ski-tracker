-- Starting mountains (T2). Reference data that production needs, so it is a
-- migration rather than seed.sql.
--
-- Sources checked 2026-11-29:
--   Belleayre: belleayre.com trail map stats (summit 3,429', vertical 1,404',
--     Discovery Lodge 2,025'); coordinates from the Wikipedia resort infobox.
--   Whiteface: whiteface.com "Mountain Vertical" (base 1,220', highest lift
--     terminus 4,386'). The summit here is the top of the lifts, not the
--     4,867' peak or the 4,650' hike-to Slides. Coordinates are the ski
--     center listing on adirondackscenicbyways.org (Route 86), not the peak.
--   Gore: goremountain.com stats (summit 3,600'; North Creek Ski Bowl base
--     998', Gore base area 1,500'). Base uses 998', the lowest lift-served
--     point, as Wikipedia and SkiCentral do. Coordinates from the Wikipedia
--     resort infobox.
-- Open-Meteo gets the elevation explicitly, so a coordinate that is off by a
-- kilometre or two only changes the grid cell, not the elevation.

insert into ski.mountains
  (slug, name, region, state, lat, lon, base_elev_ft, summit_elev_ft, timezone, conditions_url, adapter)
values
  ('belleayre', 'Belleayre', 'Northeast',   'NY', 42.1422, -74.5108, 2025, 3429, 'America/New_York',
   'https://www.belleayre.com/mountain/conditions/', 'orda'),
  ('whiteface', 'Whiteface', 'Northeast',   'NY', 44.3581, -73.8643, 1220, 4386, 'America/New_York',
   'https://whiteface.com/mountain/conditions/', 'orda'),
  ('gore',      'Gore',      'Northeast',   'NY', 43.6722, -74.0069,  998, 3600, 'America/New_York',
   'https://goremountain.com/the-mountain/conditions/', 'orda')
on conflict (slug) do nothing;
