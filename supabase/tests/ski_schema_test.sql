-- Run after shared_app_access_test.sql (which leaves user 1 as ski owner and
-- user 3 as ski member). Raises on the first failure.
\set ON_ERROR_STOP on

insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-000000000005','stranger@example.com', now());

do $$ begin
  assert (select count(*) from ski.mountains) = 25, 'twenty-five mountains seeded (3 ORDA, 7 Vail, 7 Ikon, 8 Indy)';
  assert (select count(*) from ski.mountains where adapter = 'vail' and cardinality(conditions_extra_urls) = 1) = 7,
    'each Vail mountain lists its snow report page';
  assert not exists (select 1 from ski.mountains where adapter = 'orda' and conditions_extra_urls <> '{}'),
    'ORDA mountains have one page';
  assert exists (select 1 from storage.buckets where id = 'ski-raw' and not public), 'private ski-raw bucket';
end $$;

-- Ingestion runs as the service role (bypasses RLS).
set role service_role;
with r as (
  insert into ski.scrape_runs (mountain_id, started_at, status)
  select id, '2026-11-29 14:00Z', 'ok' from ski.mountains where slug in ('whiteface', 'gore')
  returning id, mountain_id, started_at
)
insert into ski.condition_snapshots (mountain_id, run_id, observed_at, lifts_open, lifts_total, trails_open, new_snow_24h_in)
select mountain_id, id, started_at, 2, 11, 5, 3 from r;
insert into ski.condition_snapshots (mountain_id, observed_at, lifts_open, lifts_total, trails_open, new_snow_24h_in)
select id, '2026-11-29 19:00Z', 4, 11, 9, 1 from ski.mountains where slug = 'whiteface';
-- Next local day (Nov 30 03:00 ET = 08:00Z).
insert into ski.condition_snapshots (mountain_id, observed_at, lifts_open, lifts_total, trails_open)
select id, '2026-11-30 08:00Z', 1, 11, 2 from ski.mountains where slug = 'whiteface';
-- 2026-11-30 03:00Z is still Nov 29 in New York.
insert into ski.condition_snapshots (mountain_id, observed_at, lifts_open, lifts_total, trails_open)
select id, '2026-11-30 03:00Z', 3, 11, 7 from ski.mountains where slug = 'whiteface';
insert into ski.lift_status (snapshot_id, name, type, status)
select max(id), 'Cloudsplitter Gondola', 'Gondola', 'open' from ski.condition_snapshots;
insert into ski.trail_status (snapshot_id, name, status, area, features)
select max(id), 'Excelsior', 'open', 'Main', '{Groomed}' from ski.condition_snapshots;
insert into ski.weather_observations (mountain_id, observed_at, elevation, temp_f)
select id, '2026-11-29 14:00Z', 'base', 28 from ski.mountains;
insert into ski.forecasts (mountain_id, fetched_at, elevation, forecast_date, hi_f)
select id, '2026-11-29 14:00Z', 'summit', '2026-11-30', 20 from ski.mountains;
insert into ski.ticket_prices (mountain_id, ski_date, product, price_usd, source)
select id, '2026-12-05', 'adult_1day', 129, 'accesso' from ski.mountains;
reset role;

-- Non-member: sees nothing, can't write.
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
do $$ begin
  assert (select count(*) from ski.mountains) = 0, 'non-member sees 0 mountains';
  assert (select count(*) from ski.condition_snapshots) = 0, 'non-member sees 0 snapshots';
  assert (select count(*) from ski.latest_conditions) = 0, 'non-member sees 0 latest_conditions';
  assert (select count(*) from ski.daily_conditions) = 0, 'non-member sees 0 daily_conditions';
  assert (select count(*) from ski.weather_observations) + (select count(*) from ski.forecasts)
       + (select count(*) from ski.ticket_prices) + (select count(*) from ski.lift_status)
       + (select count(*) from ski.trail_status) + (select count(*) from ski.scrape_runs) = 0, 'non-member sees no time series';
  begin
    insert into ski.mountains (slug, name, region, state, lat, lon, base_elev_ft, summit_elev_ft, conditions_url, adapter)
    values ('x', 'X', 'Northeast', 'NY', 0, 0, 1, 2, 'https://x', 'orda');
    assert false, 'non-member insert should fail';
  exception when insufficient_privilege then null; end;
end $$;

-- Member: reads everything, can't write.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$ begin
  assert (select count(*) from ski.mountains) = 25, 'member sees 25 mountains';
  assert (select count(*) from ski.latest_conditions) = 25, 'latest_conditions has one row per mountain';
  assert (select lifts_open from ski.latest_conditions where slug = 'whiteface') = 1, 'latest whiteface snapshot';
  assert (select lifts_open from ski.latest_conditions where slug = 'gore') = 2, 'latest gore snapshot';
  assert (select last_run_status from ski.latest_conditions where slug = 'gore') = 'ok', 'latest run joined';
  assert (select snapshot_id from ski.latest_conditions where slug = 'belleayre') is null, 'no data yet is a null row';
  assert (select count(*) from ski.daily_conditions where mountain_id = (select id from ski.mountains where slug = 'whiteface')) = 2, 'two local days for whiteface';
  assert (select lifts_open from ski.daily_conditions d join ski.mountains m on m.id = d.mountain_id
           where m.slug = 'whiteface' and d.day = '2026-11-29') = 3, 'day uses its last local snapshot';
  assert (select max_lifts_open from ski.daily_conditions d join ski.mountains m on m.id = d.mountain_id
           where m.slug = 'whiteface' and d.day = '2026-11-29') = 4, 'day max';
  assert (select count(*) from ski.ticket_prices) = 25, 'member reads prices (one per mountain)';
  begin
    update ski.mountains set active = false;
    assert not exists (select 1 from ski.mountains where not active), 'member update should change nothing';
  end;
  begin
    insert into ski.scrape_runs (mountain_id) select id from ski.mountains limit 1;
    assert false, 'member cannot write time series';
  exception when insufficient_privilege then null; end;
end $$;

-- Owner (admin+): can manage mountains.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
update ski.mountains set active = false where slug = 'gore';
do $$ begin
  assert (select count(*) from ski.latest_conditions) = 24, 'inactive mountains drop out of latest_conditions';
end $$;
update ski.mountains set active = true where slug = 'gore';

-- anon has no access at all.
reset role; set role anon;
do $$ begin
  begin
    perform 1 from ski.mountains;
    assert false, 'anon should be refused';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'SKI SCHEMA TESTS PASSED';
