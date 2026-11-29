-- Run after ski_follows_test.sql. User 1 is ski owner, user 5 has a login but
-- no ski membership. Raises on the first failure.
\set ON_ERROR_STOP on

select set_config('test.wf_id', id::text, false) from ski.mountains where slug = 'whiteface';

-- The ingest (service role) syncs alerts: insert, update in place, clear what dropped out.
set role service_role;
do $$
declare g bigint := current_setting('test.wf_id')::bigint; n int;
begin
  n := ski.sync_weather_alerts(g, '2026-11-29T08:00Z', '[
    {"nws_id":"a","event":"Winter Storm Warning","severity":"Severe","headline":"WSW","onset":"2026-11-29T10:00Z","ends":"2999-01-01T00:00Z"},
    {"nws_id":"b","event":"Wind Chill Advisory","severity":"Moderate","headline":"WCY","onset":null,"ends":"2999-01-01T00:00Z"}
  ]');
  assert n = 2, 'two open alerts';
  n := ski.sync_weather_alerts(g, '2026-11-29T09:00Z', '[
    {"nws_id":"a","event":"Winter Storm Warning","severity":"Extreme","headline":"WSW upd","onset":"2026-11-29T10:00Z","ends":"2999-01-01T00:00Z"}
  ]');
  assert n = 1, 'b dropped out';
  assert (select severity from ski.weather_alerts where nws_id = 'a') = 'Extreme', 'updated in place';
  assert (select first_seen_at from ski.weather_alerts where nws_id = 'a') = '2026-11-29T08:00Z', 'first seen kept';
  assert (select cleared_at from ski.weather_alerts where nws_id = 'b') = '2026-11-29T09:00Z', 'b cleared';
  -- An alert that comes back is reopened.
  n := ski.sync_weather_alerts(g, '2026-11-29T10:00Z', '[
    {"nws_id":"a","event":"Winter Storm Warning","severity":"Extreme","headline":"WSW","ends":"2999-01-01T00:00Z"},
    {"nws_id":"b","event":"Wind Chill Advisory","severity":"Moderate","ends":"2000-01-01T00:00Z"}
  ]');
  assert (select cleared_at from ski.weather_alerts where nws_id = 'b') is null, 'b reopened';
  assert (select count(*) from ski.active_weather_alerts where mountain_id = g) = 1, 'ended alert not active';
  begin
    perform ski.sync_weather_alerts(g, now(), '{}');
    assert false, 'non-array refused';
  exception when raise_exception then null; end;
end $$;
reset role;

-- Members read; non-members see nothing and can't write or call the sync.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from ski.active_weather_alerts) = 1, 'member reads active alerts';
  begin
    insert into ski.weather_alerts (mountain_id, nws_id, event, fetched_at)
    values (current_setting('test.wf_id')::bigint, 'x', 'Test', now());
    assert false, 'member cannot insert';
  exception when insufficient_privilege then null; end;
  begin
    perform ski.sync_weather_alerts(current_setting('test.wf_id')::bigint, now(), '[]');
    assert false, 'member cannot sync';
  exception when insufficient_privilege then null; end;
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
do $$ begin
  assert (select count(*) from ski.weather_alerts) = 0, 'non-member reads nothing';
  assert (select count(*) from ski.active_weather_alerts) = 0, 'non-member reads no active alerts';
end $$;
reset role;

do $$ begin
  assert (select relrowsecurity from pg_class where oid = 'ski.weather_alerts'::regclass), 'RLS on';
  assert not has_table_privilege('anon', 'ski.weather_alerts', 'select'), 'anon cannot read';
  assert not has_table_privilege('anon', 'ski.active_weather_alerts', 'select'), 'anon cannot read view';
end $$;
select 'ski_weather_alerts_test ok';
