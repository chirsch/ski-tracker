-- Indy Pass mountains in New England: Jay Peak, Smugglers' Notch, Bolton
-- Valley, Burke, Magic (VT), Cannon, Waterville Valley (NH) and Saddleback (ME).
-- Unlike Epic and Ikon, Indy resorts run their own sites, so most have their
-- own adapter in packages/core/src/adapters/ (Jay Peak and Waterville share
-- `propsnow`). The home collector loads the pages like the others. Everything
-- is in `ski`; nothing in `public` changes.
--
-- Pages were loaded by the collector on CT 116 on 2026-12-20 (03:24Z-03:34Z):
--   propsnow  the report subdomain both resorts frame on their main site
--   bolton    the WordPress JSON endpoint the snow report page calls
--   cannon    the mountain report page (Next.js data script)
--   smuggs    the server-rendered winter report page
--   burke     the server-rendered weather & conditions page
--   magic     the Wix snow report page (warmup data script)
--   lumiplan  the JSON feed Saddleback's own site reads
-- Coordinates and elevations come from each resort's English Wikipedia infobox,
-- except Bolton Valley (Liftie's coordinates; base = 3,150 ft summit minus its
-- 1,704 ft vertical) and Burke's base (3,270 ft summit minus 2,011 ft vertical).
insert into ski.mountains
  (slug, name, region, state, lat, lon, base_elev_ft, summit_elev_ft, timezone,
   conditions_url, conditions_extra_urls, adapter)
values
  ('jay-peak', 'Jay Peak', 'Northeast', 'VT', 44.9294, -72.5322, 1815, 3862, 'America/New_York',
   'https://digital.jaypeakresort.com/conditions/snow-report/snow-report/', '{}', 'propsnow'),
  ('smuggs', 'Smugglers'' Notch', 'Northeast', 'VT', 44.5728, -72.7761, 1030, 3640, 'America/New_York',
   'https://www.smuggs.com/conditions/winter-report/', '{}', 'smuggs'),
  ('bolton-valley', 'Bolton Valley', 'Northeast', 'VT', 44.4216, -72.8495, 1446, 3150, 'America/New_York',
   'https://www.boltonvalley.com/wp-admin/admin-ajax.php?action=get_prop_conditions', '{}', 'bolton'),
  ('burke', 'Burke', 'Northeast', 'VT', 44.5708, -71.8932, 1259, 3270, 'America/New_York',
   'https://www.skiburke.com/the-mountain/weather-conditions', '{}', 'burke'),
  ('magic', 'Magic Mountain', 'Northeast', 'VT', 43.1928, -72.7600, 1350, 2850, 'America/New_York',
   'https://www.magicmtn.com/snow-report', '{}', 'magic'),
  ('cannon', 'Cannon', 'Northeast', 'NH', 44.1578, -71.6989, 1850, 4080, 'America/New_York',
   'https://www.cannonmt.com/mountain-report', '{}', 'cannon'),
  ('waterville', 'Waterville Valley', 'Northeast', 'NH', 43.9653, -71.5278, 1820, 3840, 'America/New_York',
   'https://features.waterville.com/propsnow/', '{}', 'propsnow'),
  ('saddleback', 'Saddleback', 'Northeast', 'ME', 44.9367, -70.5031, 2120, 4120, 'America/New_York',
   'https://saddlebackapi.netlify.app/.netlify/functions/getAll', '{}', 'lumiplan')
on conflict (slug) do nothing;

-- The dashboard's pass filter gets an Indy Pass entry. Belleayre, Whiteface and
-- Gore are Indy "Allied" resorts for 2026-27 (discounted days, not included
-- ones); they're in the group so the filter shows every mountain the pass
-- gets you onto.
insert into ski.mountain_groups (slug, name, kind, sort)
values ('indy', 'Indy Pass', 'pass', 3)
on conflict (slug) do nothing;

insert into ski.mountain_group_members (group_id, mountain_id)
select g.id, m.id
  from (values
    ('indy', 'jay-peak'), ('indy', 'smuggs'), ('indy', 'bolton-valley'), ('indy', 'burke'), ('indy', 'magic'),
    ('indy', 'cannon'), ('indy', 'waterville'), ('indy', 'saddleback'),
    ('indy', 'belleayre'), ('indy', 'whiteface'), ('indy', 'gore')
  ) as v (group_slug, mountain_slug)
  join ski.mountain_groups g on g.slug = v.group_slug
  join ski.mountains m on m.slug = v.mountain_slug
on conflict do nothing;
