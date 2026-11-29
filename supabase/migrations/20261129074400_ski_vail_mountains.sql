-- T25 (#44): the Vail Resorts (Epic) mountains in the Northeast.
--
-- Vail sites split the conditions over two pages (lift and terrain status,
-- and the snow report), so a mountain can now list extra pages. Ingestion
-- fetches conditions_url and then each extra URL, and the adapter reads them
-- as one document (packages/core/src/pages.ts).
alter table ski.mountains
  add column conditions_extra_urls text[] not null default '{}';

comment on column ski.mountains.conditions_extra_urls is
  'More pages the adapter needs besides conditions_url, fetched in order (e.g. the Vail snow report).';

-- Sources checked 2026-11-29. Elevations and coordinates come from each
-- resort's English Wikipedia infobox (Attitash's from the article's stats
-- list, using Attitash peak rather than Bear Peak). Page URLs are the ones
-- each site links from its own menu, loaded on 2026-11-29 in a browser; they
-- differ between sites (terrain-and-lift vs lift-and-terrain, Mount Snow's
-- weather-report.aspx), so don't derive them from one pattern.
insert into ski.mountains
  (slug, name, region, state, lat, lon, base_elev_ft, summit_elev_ft, timezone,
   conditions_url, conditions_extra_urls, adapter)
values
  ('hunter', 'Hunter', 'Northeast', 'NY', 42.2003, -74.2303, 1600, 3200, 'America/New_York',
   'https://www.huntermtn.com/the-mountain/mountain-conditions/lift-and-terrain-status',
   array['https://www.huntermtn.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx'], 'vail'),
  ('stowe', 'Stowe', 'Northeast', 'VT', 44.5319, -72.7875, 1559, 3719, 'America/New_York',
   'https://www.stowe.com/the-mountain/mountain-conditions/terrain-and-lift-status.aspx',
   array['https://www.stowe.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx'], 'vail'),
  ('okemo', 'Okemo', 'Northeast', 'VT', 43.4014, -72.7167, 1134, 3344, 'America/New_York',
   'https://www.okemo.com/the-mountain/mountain-conditions/lift-and-terrain-status.aspx',
   array['https://www.okemo.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx'], 'vail'),
  ('mount-snow', 'Mount Snow', 'Northeast', 'VT', 42.9590, -72.9220, 1900, 3600, 'America/New_York',
   'https://www.mountsnow.com/the-mountain/mountain-conditions/lift-and-terrain-status.aspx',
   array['https://www.mountsnow.com/the-mountain/mountain-conditions/weather-report.aspx'], 'vail'),
  ('attitash', 'Attitash', 'Northeast', 'NH', 44.0822, -71.2297, 600, 2350, 'America/New_York',
   'https://www.attitash.com/the-mountain/mountain-conditions/lift-and-terrain-status.aspx',
   array['https://www.attitash.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx'], 'vail'),
  ('wildcat', 'Wildcat', 'Northeast', 'NH', 44.2631, -71.2383, 1950, 4062, 'America/New_York',
   'https://www.skiwildcat.com/the-mountain/mountain-conditions/lift-and-terrain-status.aspx',
   array['https://www.skiwildcat.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx'], 'vail'),
  ('sunapee', 'Mount Sunapee', 'Northeast', 'NH', 43.3306, -72.0800, 1230, 2743, 'America/New_York',
   'https://www.mountsunapee.com/the-mountain/mountain-conditions/lift-and-terrain-status.aspx',
   array['https://www.mountsunapee.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx'], 'vail')
on conflict (slug) do nothing;
