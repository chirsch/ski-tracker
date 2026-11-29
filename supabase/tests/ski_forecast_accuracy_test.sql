-- ski.forecast_accuracy (T19). Run after ski_follows_test.sql (by then user 4 is a ski member and
-- user 5 isn't). Uses Belleayre in December so it doesn't collide with
-- the other tests' rows, and rolls back. Raises on the first failure.
\set ON_ERROR_STOP on
begin;

set role service_role;
-- Forecasts for Dec 10 and Dec 12 at the summit (New York is UTC-5 in December).
insert into ski.forecasts (mountain_id, fetched_at, elevation, forecast_date, snowfall_in, hi_f)
select m.id, v.fetched_at::timestamptz, 'summit', v.forecast_date::date, v.snow, v.hi
  from ski.mountains m,
  (values
    ('2026-12-09 09:00Z', '2026-12-10', 9, 30), -- Dec 9 04:00 ET: before 06:00, skipped
    ('2026-12-09 12:00Z', '2026-12-10', 4, 25), -- Dec 9 07:00 ET: lead 1 morning fetch
    ('2026-12-10 01:00Z', '2026-12-10', 5, 26), -- Dec 9 20:00 ET: later lead-1 fetch
    ('2026-12-07 13:00Z', '2026-12-10', 2, 28), -- lead 3
    ('2026-12-10 15:00Z', '2026-12-10', 1, 24), -- Dec 10 10:00 ET: lead 0, too early
    ('2026-12-11 02:00Z', '2026-12-10', 6, 23), -- Dec 10 21:00 ET: lead 0 → model
    ('2026-12-11 08:00Z', '2026-12-12', 0, 20), -- Dec 11 03:00 ET: only lead-1 fetch
    ('2026-12-12 20:00Z', '2026-12-12', 3, 21)  -- Dec 12 15:00 ET: lead 0 before 18:00
  ) as v(fetched_at, forecast_date, snow, hi)
 where m.slug = 'belleayre';
-- Resort reports on Dec 11 (two reports: the day's peak counts); none on Dec 13.
insert into ski.condition_snapshots (mountain_id, observed_at, new_snow_24h_in)
select id, t::timestamptz, s from ski.mountains,
  (values ('2026-12-11 12:00Z', 5), ('2026-12-11 14:00Z', 7)) as v(t, s)
 where slug = 'belleayre';
reset role;

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
do $$
declare r record;
begin
  assert (select count(*) from ski.forecast_accuracy a join ski.mountains m on m.id = a.mountain_id
           where m.slug = 'belleayre' and a.day >= '2026-12-01') = 3, 'three (day, lead) rows';

  select * into r from ski.forecast_accuracy a join ski.mountains m on m.id = a.mountain_id
   where m.slug = 'belleayre' and a.day = '2026-12-10' and a.lead_days = 1;
  assert r.forecast_snowfall_in = 4, 'lead 1 uses the first fetch from 06:00 local';
  assert r.forecast_hi_f = 25, 'lead 1 hi from the same fetch';
  assert r.fetched_at = '2026-12-09 12:00Z', 'lead 1 fetched_at';
  assert r.model_snowfall_in = 6, 'model = last same-day fetch after 18:00 local';
  assert r.model_hi_f = 23, 'model hi';
  assert r.reported_snow_in = 7, 'reported = next day''s peak 24h snow';
  assert r.elevation = 'summit', 'elevation passes through';

  select * into r from ski.forecast_accuracy a join ski.mountains m on m.id = a.mountain_id
   where m.slug = 'belleayre' and a.day = '2026-12-10' and a.lead_days = 3;
  assert r.forecast_snowfall_in = 2 and r.reported_snow_in = 7, 'lead 3 row';

  select * into r from ski.forecast_accuracy a join ski.mountains m on m.id = a.mountain_id
   where m.slug = 'belleayre' and a.day = '2026-12-12' and a.lead_days = 1;
  assert r.forecast_snowfall_in = 0, 'falls back to a pre-06:00 fetch';
  assert r.model_snowfall_in is null, 'no model value before 18:00 local';
  assert r.reported_snow_in is null, 'no report the next day';

  assert not exists (select 1 from ski.forecast_accuracy where lead_days < 1 or lead_days > 7), 'leads 1-7 only';
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
do $$ begin
  assert (select count(*) from ski.forecast_accuracy) = 0, 'non-member sees nothing';
end $$;

reset role; set role anon;
do $$ begin
  begin
    perform 1 from ski.forecast_accuracy;
    raise exception 'anon could read forecast_accuracy';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

rollback;
select 'ski_forecast_accuracy_test ok';
