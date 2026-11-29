-- Tests for 20261129090000_ski_trail_follows.sql. Run after ski_alerts_test.sql
-- (user 1 is a ski member with an email channel; user 8 has a login but
-- no ski membership; Gore is gone). User 9 is a ski member made here with no
-- alert channel. Raises on the first failure.
\set ON_ERROR_STOP on

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-000000000009', 'nochannel@example.com', now());
insert into public.app_members (app_id, user_id, role) values ('ski', '00000000-0000-0000-0000-000000000009', 'member');
select set_config('test.wf', id::text, false) from ski.mountains where slug = 'whiteface';
-- The alerts test unsubscribed user 1's email; switch it back on.
update ski.alert_channels set enabled = true where user_id = '00000000-0000-0000-0000-000000000001';
select set_config('test.bel', id::text, false) from ski.mountains where slug = 'belleayre';

-- ---------------------------------------------------------------- trail key

do $$ begin
  assert ski.trail_key(E'  Lower   Valley’s\tRun ') = 'lower valley''s run', 'trail key normalises like packages/core trailKey';
  assert ski.trail_key('lower valley''s run') = 'lower valley''s run', 'trail key is idempotent';
end $$;

-- ---------------------------------------------------------------- RLS

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  insert into ski.trail_follows (mountain_id, trail_name) values
    (current_setting('test.wf')::bigint, 'Skyward'),
    (current_setting('test.wf')::bigint, 'Mountain Run'),
    (current_setting('test.wf')::bigint, 'Park Lane');
  assert (select count(*) from ski.trail_follows) = 3, 'member sees own trail follows';
  assert (select trail_key from ski.trail_follows where trail_name = 'Mountain Run') = 'mountain run', 'key generated';
  begin
    insert into ski.trail_follows (mountain_id, trail_name) values (current_setting('test.wf')::bigint, ' SKYWARD ');
    assert false, 'same trail by another spelling refused';
  exception when unique_violation then null; end;
  begin
    insert into ski.trail_follows (user_id, mountain_id, trail_name)
    values ('00000000-0000-0000-0000-000000000009', current_setting('test.wf')::bigint, 'Skyward');
    assert false, 'cannot follow for someone else';
  exception when insufficient_privilege then null; end;
  begin
    insert into ski.trail_follows (trail_key, mountain_id, trail_name) values ('x', current_setting('test.wf')::bigint, 'Y');
    assert false, 'key cannot be set directly';
  exception when generated_always then null; end;
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000009';
do $$ begin
  assert (select count(*) from ski.trail_follows) = 0, 'no one else''s trail follows visible';
  insert into ski.trail_follows (mountain_id, trail_name) values (current_setting('test.wf')::bigint, 'Skyward');
  delete from ski.trail_follows where trail_name = 'Mountain Run';
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from ski.trail_follows) = 3, 'other member could not delete my trail follows';
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000008';
do $$ begin
  begin
    insert into ski.trail_follows (mountain_id, trail_name) values (current_setting('test.wf')::bigint, 'Skyward');
    assert false, 'non-member cannot follow a trail';
  exception when insufficient_privilege then null; end;
  assert (select count(*) from ski.trail_changes) = 0, 'non-member reads no changes';
end $$;
reset role;

set role anon;
do $$ begin
  begin
    perform * from ski.trail_follows;
    assert false, 'anon refused trail follows';
  exception when insufficient_privilege then null; end;
  begin
    perform * from ski.trail_changes;
    assert false, 'anon refused trail changes';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- A follower who is no longer a ski member gets nothing (row made directly).
insert into ski.trail_follows (user_id, mountain_id, trail_name)
values ('00000000-0000-0000-0000-000000000008', current_setting('test.wf')::bigint, 'Skyward');
insert into ski.alert_channels (user_id, kind) values ('00000000-0000-0000-0000-000000000008', 'email') on conflict (user_id, kind) do update set enabled = true;

-- ---------------------------------------------------------------- change detection

create function pg_temp.report(p_trails jsonb) returns jsonb language sql as $$
  select jsonb_build_object('liftsOpen', 1, 'trailsOpen', 1, 'trails', p_trails)
$$;

do $$
declare
  wf bigint := current_setting('test.wf')::bigint;
  a bigint; b bigint; c bigint; d bigint;
  n integer;
  ev record;
begin
  delete from ski.alert_deliveries;
  delete from ski.alert_events;

  a := ski.ingest_conditions(wf, null, now() + interval '1 day', pg_temp.report('[
    {"name": "Skyward", "status": "closed", "difficulty": "Expert Only"},
    {"name": "Mountain Run", "status": "open", "groomed": false},
    {"name": "Park Lane", "status": "closed", "area": "North"},
    {"name": "Gone Trail", "status": "open"}]'));

  -- Next report: Skyward opens, Mountain Run is groomed (no status change),
  -- Park Lane is listed twice (closed and open, so open), Gone Trail vanished,
  -- New Trail appeared.
  b := ski.ingest_conditions(wf, null, now() + interval '1 day 1 hour', pg_temp.report('[
    {"name": "Skyward", "status": "open", "difficulty": "Expert Only"},
    {"name": "Mountain Run", "status": "open", "groomed": true},
    {"name": "Park Lane", "status": "closed", "area": "North"},
    {"name": "Park Lane ", "status": "open", "area": "Terrain Parks"},
    {"name": "New Trail", "status": "open"}]'));

  assert (select count(*) from ski.trail_changes where snapshot_id = b) = 3, 'three changes recorded';
  assert exists (select 1 from ski.trail_changes where snapshot_id = b and prev_snapshot_id = a
                  and trail_key = 'skyward' and field = 'status' and old_value = 'closed' and new_value = 'open'), 'Skyward opened';
  assert exists (select 1 from ski.trail_changes where snapshot_id = b and trail_key = 'park lane'
                  and field = 'status' and new_value = 'open'), 'duplicate listing takes the more open status';
  assert exists (select 1 from ski.trail_changes where snapshot_id = b and trail_key = 'mountain run'
                  and field = 'groomed' and old_value = 'false' and new_value = 'true'), 'grooming recorded';
  assert not exists (select 1 from ski.trail_changes where snapshot_id = b and trail_key in ('gone trail', 'new trail')),
    'appearing or vanishing trails are not changes';

  -- User 1 follows Skyward and Park Lane, which both changed: one batched
  -- event, one delivery per enabled channel. User 9 has no channel; user 8 is
  -- not a member.
  select * into ev from ski.alert_events where kind = 'trail_status' and (details ->> 'snapshot_id')::bigint = b;
  assert (select count(*) from ski.alert_events where kind = 'trail_status' and (details ->> 'snapshot_id')::bigint = b) = 1, 'one event';
  assert ev.details ->> 'headline' = 'Whiteface: 2 trails you follow changed', 'batched headline: ' || (ev.details ->> 'headline');
  assert ev.details -> 'lines' = '["Park Lane: closed → open", "Skyward: closed → open"]'::jsonb, 'lines: ' || (ev.details -> 'lines')::text;
  assert ev.details ->> 'path' = '/m/whiteface', 'path';
  assert ev.start_date = ev.end_date and ev.total_in = 0, 'event dates and total';
  assert (select array_agg(distinct user_id) from ski.alert_deliveries where event_id = ev.id)
         = array['00000000-0000-0000-0000-000000000001'::uuid], 'only the member with a channel';
  assert (select count(*) from ski.alert_deliveries where event_id = ev.id)
         = (select count(*) from ski.alert_channels where user_id = '00000000-0000-0000-0000-000000000001' and enabled),
    'one delivery per enabled channel';
  assert (select bool_and(status = 'queued' and reason = 'new') from ski.alert_deliveries where event_id = ev.id), 'queued';

  -- Running the queue again for the same snapshot adds nothing.
  n := ski.queue_trail_alerts(array[b]);
  assert n = 0, 'requeue is a no-op';

  -- One followed trail goes on hold: a single-trail headline. A snapshot with no
  -- trail rows in between is skipped when finding the previous one.
  c := ski.ingest_conditions(wf, null, now() + interval '1 day 2 hours', pg_temp.report('[]'));
  d := ski.ingest_conditions(wf, null, now() + interval '1 day 3 hours', pg_temp.report('[
    {"name": "Skyward", "status": "hold"},
    {"name": "Mountain Run", "status": "open", "groomed": true},
    {"name": "Park Lane", "status": "open"}]'));
  assert (select prev_snapshot_id from ski.trail_changes where snapshot_id = d and trail_key = 'skyward') = b,
    'previous snapshot is the last one with trails';
  assert (select details ->> 'headline' from ski.alert_events
           where kind = 'trail_status' and (details ->> 'snapshot_id')::bigint = d)
         = 'Whiteface: Skyward is now on hold', 'single-trail headline';
end $$;

-- A different mountain's changes don't reach Whiteface followers.
do $$
declare bel bigint := current_setting('test.bel')::bigint;
begin
  perform ski.ingest_conditions(bel, null, now() + interval '1 day', pg_temp.report('[{"name": "Skyward", "status": "closed"}]'));
  perform ski.ingest_conditions(bel, null, now() + interval '1 day 1 hour', pg_temp.report('[{"name": "Skyward", "status": "open"}]'));
  assert exists (select 1 from ski.trail_changes where mountain_id = bel and trail_key = 'skyward'), 'Belleayre change recorded';
  assert not exists (select 1 from ski.alert_events where kind = 'trail_status' and mountain_id = bel), 'no Belleayre alert';
end $$;

-- Members read the change log.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000009';
do $$ begin
  assert (select count(*) from ski.trail_changes) >= 5, 'member reads changes';
  begin
    insert into ski.trail_changes (mountain_id, snapshot_id, observed_at, trail_key, trail_name, field)
    select mountain_id, snapshot_id, observed_at, 'x', 'x', 'status' from ski.trail_changes limit 1;
    assert false, 'members cannot write changes';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Rows go away with the user and the mountain.
delete from auth.users where id = '00000000-0000-0000-0000-000000000009';
do $$ begin
  assert not exists (select 1 from ski.trail_follows where user_id = '00000000-0000-0000-0000-000000000009'), 'follows cascade with user';
end $$;
delete from ski.mountains where slug = 'belleayre';
do $$ begin
  assert not exists (select 1 from ski.trail_changes where mountain_id = current_setting('test.bel')::bigint), 'changes cascade with mountain';
end $$;
select 'SKI TRAIL FOLLOWS TESTS PASSED';
