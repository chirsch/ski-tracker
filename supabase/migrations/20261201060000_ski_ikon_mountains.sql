-- The Ikon Pass mountains in the Northeast: Killington and Pico (Powdr),
-- Stratton and Sugarbush (Alterra), Loon, Sunday River and Sugarloaf (Boyne).
-- Each platform has its own adapter in packages/core/src/adapters/, and the
-- home collector loads the pages like the ORDA and Vail ones. Everything is in
-- `ski`; nothing in `public` changes.
--
-- Sources checked 2026-12-01. Coordinates and elevations come from each
-- resort's English Wikipedia infobox (Pico's coordinates from the article's
-- page coordinates, Loon's from "Loon Mountain Ski Resort"). Page URLs were
-- loaded in a browser on 2026-12-01:
--   powdr    server-rendered lifts-and-trails page
--   alterra  the mountain report page; its widget renders in the browser
--   boyne    the JSON endpoint the resort's own mountain report page calls
insert into ski.mountains
  (slug, name, region, state, lat, lon, base_elev_ft, summit_elev_ft, timezone,
   conditions_url, conditions_extra_urls, adapter)
values
  ('killington', 'Killington', 'Northeast', 'VT', 43.6260, -72.7980, 1165, 4241, 'America/New_York',
   'https://killington.com/lifts-and-trails-status', '{}', 'powdr'),
  ('pico', 'Pico', 'Northeast', 'VT', 43.6617, -72.8425, 2000, 3967, 'America/New_York',
   'https://picomountain.com/lifts-and-trails-status', '{}', 'powdr'),
  ('stratton', 'Stratton', 'Northeast', 'VT', 43.1142, -72.9067, 1872, 3875, 'America/New_York',
   'https://www.stratton.com/the-mountain/mountain-report', '{}', 'alterra'),
  ('sugarbush', 'Sugarbush', 'Northeast', 'VT', 44.1351, -72.8860, 1483, 4083, 'America/New_York',
   'https://www.sugarbush.com/mountain/conditions', '{}', 'alterra'),
  ('loon', 'Loon', 'Northeast', 'NH', 44.0361, -71.6217, 860, 3050, 'America/New_York',
   'https://www.loonmtn.com/api/reportpal?resortName=lm&useReportPal=true', '{}', 'boyne'),
  ('sunday-river', 'Sunday River', 'Northeast', 'ME', 44.4734, -70.8569, 800, 3140, 'America/New_York',
   'https://www.sundayriver.com/api/reportpal?resortName=sr&useReportPal=true', '{}', 'boyne'),
  ('sugarloaf', 'Sugarloaf', 'Northeast', 'ME', 45.0314, -70.3131, 1417, 4237, 'America/New_York',
   'https://www.sugarloaf.com/api/reportpal?resortName=sl&useReportPal=true', '{}', 'boyne')
on conflict (slug) do nothing;

-- The dashboard's pass filter (ski.mountain_groups) gets an Ikon Pass entry.
insert into ski.mountain_groups (slug, name, kind, sort)
values ('ikon', 'Ikon Pass', 'pass', 2)
on conflict (slug) do nothing;

insert into ski.mountain_group_members (group_id, mountain_id)
select g.id, m.id
  from (values
    ('ikon', 'killington'), ('ikon', 'pico'), ('ikon', 'stratton'), ('ikon', 'sugarbush'),
    ('ikon', 'loon'), ('ikon', 'sunday-river'), ('ikon', 'sugarloaf')
  ) as v (group_slug, mountain_slug)
  join ski.mountain_groups g on g.slug = v.group_slug
  join ski.mountains m on m.slug = v.mountain_slug
on conflict do nothing;
