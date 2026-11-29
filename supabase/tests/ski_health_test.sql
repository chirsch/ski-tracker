-- Tests for 20261129093500_ski_health_alerts.sql. Run last.
-- User 1 is the ski owner (an admin, email channel switched off by the
-- unsubscribe test); user 4 is a plain ski member; user 9 is made an admin
-- here with no channels. Belleayre and Whiteface are active, in New York time.
-- Raises on the first failure.
\set ON_ERROR_STOP on

delete from ski.alert_deliveries;
delete from ski.alert_events;
delete from ski.condition_snapshots;
delete from ski.scrape_runs;
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-000000000009', 'admin2@example.com', now());
insert into public.app_members (app_id, user_id, role) values
  ('ski', '00000000-0000-0000-0000-000000000009', 'admin');
-- Earlier suites delete some mountains; this one needs exactly Belleayre and
-- Whiteface active, so put them back and switch the others off until the end.
insert into ski.mountains (slug, name, region, state, lat, lon, base_elev_ft, summit_elev_ft, timezone, conditions_url, adapter)
values ('belleayre', 'Belleayre', 'Northeast', 'NY', 42.1422, -74.5108, 2025, 3429, 'America/New_York',
        'https://www.belleayre.com/mountain/conditions/', 'orda'),
       ('whiteface', 'Whiteface', 'Northeast', 'NY', 44.3581, -73.8643, 1220, 4386, 'America/New_York',
        'https://whiteface.com/mountain/conditions/', 'orda')
on conflict (slug) do update set active = true;
create temp table _health_switched_off as
  select id from ski.mountains where active and slug not in ('belleayre', 'whiteface');
update ski.mountains set active = false where id in (select id from _health_switched_off);
select set_config('test.bel', id::text, false) from ski.mountains where slug = 'belleayre';
select set_config('test.wf', id::text, false) from ski.mountains where slug = 'whiteface';

-- ---------------------------------------------------------------- helpers

do $$ begin
  -- 8 PM to 9 AM Eastern: 8-9 PM and 7-9 AM count.
  assert ski.operating_hours_between('2026-12-05 01:00Z', '2026-12-05 14:00Z', 'America/New_York') = 3,
    'overnight hours skipped';
  assert ski.operating_hours_between('2026-12-05 14:00Z', '2026-12-05 15:30Z', 'America/New_York') = 1.5, 'daytime counts';
  assert ski.operating_hours_between('2026-12-05 03:00Z', '2026-12-05 11:00Z', 'America/New_York') = 0, 'night only';
  assert ski.operating_hours_between('2026-12-05 15:00Z', '2026-12-05 14:00Z', 'America/New_York') = 0, 'backwards is 0';
  -- Two full days: 14 hours each, plus 9-10 AM.
  assert ski.operating_hours_between('2026-12-03 14:00Z', '2026-12-05 15:00Z', 'America/New_York') = 29, 'multi-day';
  assert ski.health_duration('2026-12-05 20:00Z', '2026-12-05 20:30Z') = '30 minutes', 'minutes';
  assert ski.health_duration('2026-12-05 20:00Z', '2026-12-06 02:00Z') = '6 hours', 'hours';
  assert ski.health_duration('2026-12-01 20:00Z', '2026-12-05 20:00Z') = '4 days', 'days';
end $$;

-- ---------------------------------------------------------------- no recent run

insert into ski.scrape_runs (mountain_id, started_at, finished_at, status) values
  (current_setting('test.bel')::bigint, '2026-12-05 13:00Z', '2026-12-05 13:01Z', 'ok'),
  (current_setting('test.wf')::bigint,  '2026-12-05 13:00Z', '2026-12-05 13:01Z', 'ok'),
  (current_setting('test.wf')::bigint,  '2026-12-05 19:00Z', '2026-12-05 19:01Z', 'unchanged');

do $$
declare e ski.alert_events;
begin
  assert ski.check_health('2026-12-05 14:00Z') = 0, 'fresh: nothing';
  assert (select count(*) from ski.health_incidents) = 0, 'no incidents';
  -- Belleayre: last ok 8 AM, now 3 PM = 7 operating hours.
  assert ski.check_health('2026-12-05 20:00Z') = 2, 'both admins told';
  assert (select count(*) from ski.health_incidents where resolved_at is null) = 1, 'one incident';
  assert (select kind from ski.health_incidents where mountain_id = current_setting('test.bel')::bigint) = 'no_recent_run', 'kind';
  select * into e from ski.alert_events where kind = 'health_problem';
  assert e.details ->> 'headline' = 'Belleayre: no conditions update since Sat Dec 5, 8:00 AM', e.details ->> 'headline';
  assert e.details ->> 'lines' like '%7 hours%', e.details ->> 'lines';
  assert e.details ->> 'audience' = 'admin' and e.details ->> 'path' = '/m/belleayre', 'details';
  assert (select array_agg(user_id::text order by user_id) from ski.alert_deliveries)
       = array['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000009'], 'admins only';
  assert (select bool_and(ch.kind = 'email') from ski.alert_deliveries dl join ski.alert_channels ch on ch.id = dl.channel_id), 'by email';
  assert not (select enabled from ski.alert_channels where user_id = '00000000-0000-0000-0000-000000000009' and kind = 'email'),
    'channel made switched off, so snow alerts stay off';
  assert (select count(*) from ski.alert_deliveries where status = 'queued' and send_after = '2026-12-05 20:00Z') = 2, 'due now';
  -- Still stale an hour later: no repeat.
  assert ski.check_health('2026-12-05 21:00Z') = 0, 'no repeat';
  assert (select count(*) from ski.alert_deliveries) = 2, 'still 2 deliveries';
end $$;

-- The sender gets the admin's address even though the channel is off.
update ski.alert_deliveries set send_after = now() - interval '1 minute';
set role service_role;
do $$
declare r record;
begin
  select * into r from ski.claim_due_deliveries() where user_id = '00000000-0000-0000-0000-000000000009';
  assert r.target = 'admin2@example.com' and r.event_kind = 'health_problem', 'claimed';
end $$;
reset role;
update ski.alert_deliveries set status = 'sent', sent_at = now() where status = 'sending';

-- Recovery: an ok run comes in.
insert into ski.scrape_runs (mountain_id, started_at, finished_at, status) values
  (current_setting('test.bel')::bigint, '2026-12-05 20:20Z', '2026-12-05 20:21Z', 'ok');
do $$
declare e ski.alert_events;
begin
  assert ski.check_health('2026-12-05 20:30Z') = 2, 'recovery to both';
  assert (select resolved_at from ski.health_incidents where kind = 'no_recent_run') = '2026-12-05 20:30Z', 'resolved';
  select * into e from ski.alert_events where kind = 'health_recovered';
  assert e.details ->> 'headline' = 'Belleayre: conditions updates are back', e.details ->> 'headline';
  assert e.details -> 'lines' ->> 0 = 'Fixed after 30 minutes.', e.details ->> 'lines';
  assert ski.check_health('2026-12-05 20:45Z') = 0, 'recovered once';
end $$;
update ski.alert_deliveries set status = 'sent', sent_at = now() where status = 'queued';

-- ---------------------------------------------------------------- repeated errors

insert into ski.scrape_runs (mountain_id, started_at, finished_at, status, http_status, error) values
  (current_setting('test.wf')::bigint, '2026-12-05 20:40Z', '2026-12-05 20:41Z', 'error', null, 'connection reset'),
  (current_setting('test.wf')::bigint, '2026-12-05 20:50Z', '2026-12-05 20:51Z', 'error', 503, null);
-- A run still in progress (no status) doesn't count either way.
insert into ski.scrape_runs (mountain_id, started_at, status) values
  (current_setting('test.wf')::bigint, '2026-12-05 20:58Z', null);
do $$ begin
  assert ski.check_health('2026-12-05 20:55Z') = 0, 'two errors: not yet';
end $$;
insert into ski.scrape_runs (mountain_id, started_at, finished_at, status, http_status, error) values
  (current_setting('test.wf')::bigint, '2026-12-05 21:00Z', '2026-12-05 21:01Z', 'error', 403, null);
do $$
declare e ski.alert_events;
begin
  assert ski.check_health('2026-12-05 21:05Z') = 2, 'three errors: told';
  select * into e from ski.alert_events where kind = 'health_problem' and mountain_id = current_setting('test.wf')::bigint;
  assert e.details ->> 'headline' = 'Whiteface: the last 3 conditions checks failed', e.details ->> 'headline';
  assert e.details -> 'lines' ->> 0 = 'Latest error: HTTP 403', e.details ->> 'lines';
  assert (select details ->> 'http_status' from ski.health_incidents where kind = 'repeated_errors') = '403', 'details kept';
end $$;

-- It clears before anyone was told (say quiet hours held it): the queued
-- message is dropped and no recovery goes out.
insert into ski.scrape_runs (mountain_id, started_at, finished_at, status) values
  (current_setting('test.wf')::bigint, '2026-12-05 21:10Z', '2026-12-05 21:11Z', 'unchanged');
do $$ begin
  assert ski.check_health('2026-12-05 21:15Z') = 0, 'no recovery for an unsent problem';
  assert (select count(*) from ski.alert_deliveries dl join ski.alert_events e on e.id = dl.event_id
           where e.mountain_id = current_setting('test.wf')::bigint and dl.status = 'skipped'
             and dl.error = 'recovered before it was sent') = 2, 'problem message dropped';
  assert (select resolved_at is not null from ski.health_incidents where kind = 'repeated_errors'), 'resolved';
end $$;

-- ---------------------------------------------------------------- blank fields

-- User 9 opts out of health alerts.
insert into ski.alert_settings (user_id, health_enabled) values ('00000000-0000-0000-0000-000000000009', false);
insert into ski.condition_snapshots (mountain_id, observed_at, lifts_open, trails_open) values
  (current_setting('test.bel')::bigint, '2026-12-05 20:20Z', 5, 10),
  (current_setting('test.bel')::bigint, '2026-12-05 21:20Z', null, 12);
do $$
declare e ski.alert_events;
begin
  assert ski.check_health('2026-12-05 21:25Z') = 1, 'only user 1 now';
  assert (select user_id from ski.alert_deliveries where status = 'queued') = '00000000-0000-0000-0000-000000000001', 'opted out';
  assert (select details -> 'fields' from ski.health_incidents where kind = 'blank_fields' and resolved_at is null)
       = '["lifts_open"]'::jsonb, 'fields';
  select * into e from ski.alert_events where kind = 'health_problem' and details ->> 'incident_kind' = 'blank_fields';
  assert e.details ->> 'headline' = 'Belleayre: the report came back without lifts open', e.details ->> 'headline';
end $$;
update ski.alert_deliveries set status = 'sent', sent_at = now() where status = 'queued';

-- Trails go blank too: the open incident stays as it was, no new message.
insert into ski.condition_snapshots (mountain_id, observed_at, lifts_open, trails_open) values
  (current_setting('test.bel')::bigint, '2026-12-05 22:20Z', null, null);
do $$ begin
  assert ski.check_health('2026-12-05 22:25Z') = 0, 'no repeat';
  assert (select count(*) from ski.health_incidents where kind = 'blank_fields') = 1, 'one incident';
end $$;
-- Lifts are back; trails still blank. The incident was about lifts, so it clears.
insert into ski.condition_snapshots (mountain_id, observed_at, lifts_open, trails_open) values
  (current_setting('test.bel')::bigint, '2026-12-05 23:20Z', 6, null);
do $$ begin
  assert ski.check_health('2026-12-05 23:25Z') = 1, 'recovery to user 1';
  assert (select count(*) from ski.health_incidents where kind = 'blank_fields' and resolved_at is null) = 0, 'cleared';
  -- The new snapshot has no trails, but neither did the one before: not a parse break.
  assert ski.check_health('2026-12-05 23:30Z') = 0, 'no new incident';
end $$;

-- An inactive mountain is never checked.
do $$ begin
  assert not exists (select 1 from ski.health_incidents i join ski.mountains m on m.id = i.mountain_id where not m.active), 'inactive skipped';
end $$;

-- ---------------------------------------------------------------- RLS

-- Open one incident so the view has something to show.
insert into ski.health_incidents (mountain_id, kind, opened_at) values
  (current_setting('test.wf')::bigint, 'no_recent_run', '2026-12-06 15:00Z');

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
do $$ begin
  assert (select count(*) from ski.health_incidents) = 4, 'members read incidents';
  assert (select last_success_at from ski.mountain_health where slug = 'belleayre') = '2026-12-05 20:20Z', 'last success';
  assert (select last_success_at from ski.mountain_health where slug = 'whiteface') = '2026-12-05 21:10Z', 'unchanged counts';
  assert (select open_incidents -> 0 ->> 'kind' from ski.mountain_health where slug = 'whiteface') = 'no_recent_run', 'open incidents';
  assert (select open_incidents from ski.mountain_health where slug = 'belleayre') = '[]'::jsonb, 'none open';
  assert ski.operating_hours_between('2026-12-05 14:00Z', '2026-12-05 15:00Z', 'America/New_York') = 1, 'members can call';
  begin
    insert into ski.health_incidents (mountain_id, kind) values (current_setting('test.wf')::bigint, 'blank_fields');
    assert false, 'members cannot write incidents';
  exception when insufficient_privilege then null; end;
  begin
    perform ski.check_health();
    assert false, 'members cannot run the check';
  exception when insufficient_privilege then null; end;
  -- Members can switch their own health alerts off.
  insert into ski.alert_settings (health_enabled) values (false);
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000008';
do $$ begin
  assert (select count(*) from ski.health_incidents) = 0, 'non-member sees none';
  assert (select count(*) from ski.mountain_health) = 0, 'non-member sees no health';
end $$;
reset role;
set role anon;
do $$ begin
  begin
    perform * from ski.health_incidents;
    assert false, 'anon refused';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ---------------------------------------------------------------- cron

do $$
declare r net.http_request_queue;
begin
  assert (select schedule from cron.job where jobname = 'ski-health') = '5,20,35,50 * * * *', 'cron job';
  update ski.alert_deliveries set status = 'sent' where status in ('queued', 'sending');
  -- No quiet hours, so the messages are due whatever the clock says.
  insert into ski.alert_settings (user_id, quiet_hours) values ('00000000-0000-0000-0000-000000000001', false)
  on conflict (user_id) do update set quiet_hours = false;
  -- Both mountains last fetched three days ago.
  delete from ski.health_incidents;
  delete from ski.scrape_runs;
  insert into ski.scrape_runs (mountain_id, started_at, status)
  select id, now() - interval '3 days', 'ok' from ski.mountains where active;
  delete from net.http_request_queue;
  assert ski.run_health_check() = 2, 'both mountains stale, user 1 told twice';
  select * into r from net.http_request_queue order by id desc limit 1;
  assert r.url = 'https://example.supabase.co/functions/v1/notify', 'notify called';
end $$;

-- Incidents go away with their mountain.
delete from ski.mountains where id = current_setting('test.wf')::bigint;
do $$ begin
  assert not exists (select 1 from ski.health_incidents where mountain_id = current_setting('test.wf')::bigint), 'cascade';
end $$;
update ski.mountains set active = true where id in (select id from _health_switched_off);
select 'SKI HEALTH TESTS PASSED';
