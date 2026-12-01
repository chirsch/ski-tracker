-- Webcam links for the Vail mountains (T23 follow-up to T25). Each resort
-- shows its cams as Brownrice players on one "Mountain Cams" page, so the
-- cams share that page's URL. Links only, like the ORDA cams: no terms that
-- allow embedding were found. Labels are the resort's own, checked in a
-- browser on 2026-12-01. Everything is in `ski`; nothing in `public` changes.

insert into ski.mountain_webcams (mountain_id, label, page_url, sort)
select m.id, v.label, 'https://' || v.host || '/the-mountain/mountain-conditions/mountain-cams.aspx', v.sort
  from (values
    ('hunter',     'www.huntermtn.com',    'Base Area',           0),
    ('hunter',     'www.huntermtn.com',    'Midstation',          1),
    ('hunter',     'www.huntermtn.com',    'Hunter East',         2),
    ('hunter',     'www.huntermtn.com',    'Summit',              3),
    ('stowe',      'www.stowe.com',        'Stowe',               0),
    ('stowe',      'www.stowe.com',        'Snow Stake',          1),
    ('stowe',      'www.stowe.com',        'Spruce Peak Village', 2),
    ('stowe',      'www.stowe.com',        'Gondola',             3),
    ('okemo',      'www.okemo.com',        'Summit',              0),
    ('okemo',      'www.okemo.com',        'Snow Stake',          1),
    ('okemo',      'www.okemo.com',        'Sugar House',         2),
    ('okemo',      'www.okemo.com',        'Roundhouse',          3),
    ('mount-snow', 'www.mountsnow.com',    'Snow Stake',          0),
    ('mount-snow', 'www.mountsnow.com',    'Summit',              1),
    ('mount-snow', 'www.mountsnow.com',    'Somerset',            2),
    ('mount-snow', 'www.mountsnow.com',    'Carinthia',           3),
    ('mount-snow', 'www.mountsnow.com',    'Main Base Area',      4),
    ('attitash',   'www.attitash.com',     'Attitash Base Area',  0),
    ('attitash',   'www.attitash.com',     'Bear Peak Base Area', 1),
    ('attitash',   'www.attitash.com',     'Snow Stake',          2),
    ('wildcat',    'www.skiwildcat.com',   'Base Area',           0),
    ('wildcat',    'www.skiwildcat.com',   'Snow Stake',          1),
    ('wildcat',    'www.skiwildcat.com',   'Base Lodge',          2),
    ('sunapee',    'www.mountsunapee.com', 'Summit',              0),
    ('sunapee',    'www.mountsunapee.com', 'Spruce Lodge',        1),
    ('sunapee',    'www.mountsunapee.com', 'Express Lift',        2)
  ) as v (slug, host, label, sort)
  join ski.mountains m on m.slug = v.slug
 where not exists (select 1 from ski.mountain_webcams w where w.mountain_id = m.id);
