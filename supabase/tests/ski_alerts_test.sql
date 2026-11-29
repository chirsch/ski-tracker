-- Tests for 20261129080000_ski_alerts.sql. Run after ski_follows_test.sql
-- (Gore and user 6 are gone by then). User 1 is the ski owner; user 7 is a
-- ski member made here; user 8 has a login but no ski membership. Raises on
-- the first failure.
\set ON_ERROR_STOP on

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-000000000007', 'friend@example.com', now()),
  ('00000000-0000-0000-0000-000000000008', 'outsider@example.com', now());
insert into public.app_members (app_id, user_id, role) values ('ski', '00000000-0000-0000-0000-000000000007', 'member');
delete from ski.follows;
select set_config('test.wf', id::text, false) from ski.mountains where slug = 'whiteface';

-- ---------------------------------------------------------------- RLS

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  insert into ski.follows (mountain_id) values (current_setting('test.wf')::bigint);
  insert into ski.alert_channels (kind) values ('email');
  begin
    insert into ski.alert_channels (kind, target) values ('telegram', '999');
    assert false, 'members cannot add a telegram channel themselves';
  exception when insufficient_privilege then null; end;
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000007';
do $$ begin
  insert into ski.follows (mountain_id) values (current_setting('test.wf')::bigint);
  insert into ski.alert_settings (storm_min_in, powder_enabled) values (8, false);
  insert into ski.alert_channels (kind) values ('email');
  assert (select count(*) from ski.alert_channels) = 1, 'sees only own channel';
  assert (select count(*) from ski.alert_settings) = 1, 'sees only own settings';
  update ski.alert_channels set enabled = false;
  update ski.alert_channels set enabled = true;
  begin
    update ski.alert_channels set target = 'x';
    assert false, 'target cannot be changed';
  exception when insufficient_privilege then null; end;
  begin
    insert into ski.alert_settings (user_id) values ('00000000-0000-0000-0000-000000000001');
    assert false, 'cannot write settings for someone else';
  exception when insufficient_privilege or unique_violation then null; end;
  begin
    insert into ski.alert_settings (storm_min_in) values (0);
    assert false, 'threshold checked';
  exception when check_violation or unique_violation then null; end;
  begin
    perform ski.detect_alerts();
    assert false, 'members cannot run detection';
  exception when insufficient_privilege then null; end;
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000008';
do $$ begin
  begin
    insert into ski.alert_channels (kind) values ('email');
    assert false, 'non-member cannot add a channel';
  exception when insufficient_privilege then null; end;
  assert (select count(*) from ski.alert_events) = 0, 'non-member sees no events';
end $$;
reset role;

-- A non-member who somehow follows and has a channel still gets nothing.
insert into ski.follows (user_id, mountain_id) values ('00000000-0000-0000-0000-000000000008', current_setting('test.wf')::bigint);
insert into ski.alert_channels (user_id, kind) values ('00000000-0000-0000-0000-000000000008', 'email');

set role anon;
do $$ begin
  begin
    perform * from ski.alert_channels;
    assert false, 'anon refused';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ---------------------------------------------------------------- quiet hours

do $$ begin
  assert ski.alert_send_after('2026-12-02 04:00Z', true) = '2026-12-02 12:00Z', '11 PM waits for 7 AM';
  assert ski.alert_send_after('2026-12-02 10:00Z', true) = '2026-12-02 12:00Z', '5 AM waits for 7 AM';
  assert ski.alert_send_after('2026-12-02 15:00Z', true) = '2026-12-02 15:00Z', 'daytime goes now';
  assert ski.alert_send_after('2026-12-02 04:00Z', false) = '2026-12-02 04:00Z', 'quiet hours off';
  assert ski.alert_send_after('2026-07-02 03:00Z', true) = '2026-07-02 11:00Z', 'daylight time';
end $$;

-- ---------------------------------------------------------------- storms

-- Forecast fetched 10:07 AM Eastern on Dec 1: Dec 2-3 is a 7 in storm; Dec 5 is
-- outside the 3-day window and not part of it.
insert into ski.forecasts (mountain_id, fetched_at, elevation, forecast_date, snowfall_in)
select current_setting('test.wf')::bigint, '2026-12-01 15:07Z', 'summit', d::date, s
  from (values ('2026-12-01', 0.5), ('2026-12-02', 3), ('2026-12-03', 4), ('2026-12-04', 0.2), ('2026-12-05', 5)) v(d, s);
-- Base elevation is ignored.
insert into ski.forecasts (mountain_id, fetched_at, elevation, forecast_date, snowfall_in)
values (current_setting('test.wf')::bigint, '2026-12-01 15:07Z', 'base', '2026-12-01', 20);

set role service_role;
do $$
declare e ski.alert_events;
begin
  assert ski.detect_alerts('2026-12-01 15:12Z') = 1, 'owner queued (friend needs 8 in, outsider not a member)';
  select * into e from ski.alert_events where kind = 'storm';
  assert e.start_date = '2026-12-02' and e.end_date = '2026-12-03', 'storm days';
  assert e.total_in = 7, 'storm total';
  assert jsonb_array_length(e.details) = 2, 'per-day breakdown';
  assert (select user_id from ski.alert_deliveries) = '00000000-0000-0000-0000-000000000001', 'owner';
  assert (select reason from ski.alert_deliveries) = 'new', 'reason new';
  assert ski.detect_alerts('2026-12-01 15:27Z') = 0, 'running again sends nothing';
end $$;
reset role;

-- The storm grows to 11 in: the owner gets an upgrade, the friend's 8 in is met.
insert into ski.forecasts (mountain_id, fetched_at, elevation, forecast_date, snowfall_in)
select current_setting('test.wf')::bigint, '2026-12-01 16:07Z', 'summit', d::date, s
  from (values ('2026-12-01', 0), ('2026-12-02', 5), ('2026-12-03', 6), ('2026-12-04', 0)) v(d, s);
set role service_role;
do $$ begin
  assert ski.detect_alerts('2026-12-01 16:12Z') = 2, 'upgrade + friend';
  assert (select count(*) from ski.alert_events where kind = 'storm') = 1, 'same storm row';
  assert (select reason from ski.alert_deliveries where user_id = '00000000-0000-0000-0000-000000000001' order by id desc limit 1) = 'upgrade', 'upgrade';
  assert (select total_in from ski.alert_events where kind = 'storm') = 11, 'total updated';
end $$;
reset role;

-- The storm slides a day later and grows 1 in: still the same storm, and not
-- enough growth to re-send.
insert into ski.forecasts (mountain_id, fetched_at, elevation, forecast_date, snowfall_in)
select current_setting('test.wf')::bigint, '2026-12-01 17:07Z', 'summit', d::date, s
  from (values ('2026-12-02', 0), ('2026-12-03', 6), ('2026-12-04', 6)) v(d, s);
set role service_role;
do $$ begin
  assert ski.detect_alerts('2026-12-01 17:12Z') = 0, 'small growth sends nothing';
  assert (select count(*) from ski.alert_events where kind = 'storm') = 1, 'slid storm is the same row';
  assert (select start_date from ski.alert_events where kind = 'storm') = '2026-12-03', 'dates follow the forecast';
  -- Six hours without a fresh forecast: nothing is updated.
  perform ski.detect_alerts('2026-12-01 23:30Z');
  assert (select updated_at from ski.alert_events where kind = 'storm') = '2026-12-01 17:12Z', 'stale forecast ignored';
end $$;
reset role;

-- ---------------------------------------------------------------- powder

insert into ski.condition_snapshots (mountain_id, observed_at, report_updated_at, new_snow_24h_in, lifts_open, lifts_total)
values (current_setting('test.wf')::bigint, '2026-12-01 13:00Z', '2026-12-01 12:30Z', 5, 6, 11);
set role service_role;
do $$ begin
  -- Only the owner: the friend switched powder alerts off.
  assert ski.detect_alerts('2026-12-01 13:05Z') = 1, 'powder to owner';
  assert (select total_in from ski.alert_events where kind = 'powder') = 5, 'powder total';
  assert (select details ->> 'lifts_open' from ski.alert_events where kind = 'powder') = '6', 'powder details';
end $$;
reset role;
insert into ski.condition_snapshots (mountain_id, observed_at, report_updated_at, new_snow_24h_in)
values (current_setting('test.wf')::bigint, '2026-12-01 14:00Z', '2026-12-01 13:45Z', 7);
set role service_role;
do $$ begin
  assert ski.detect_alerts('2026-12-01 14:05Z') = 0, 'powder is sent once a day';
  assert (select count(*) from ski.alert_events where kind = 'powder') = 1, 'one powder row a day';
  assert (select total_in from ski.alert_events where kind = 'powder') = 7, 'powder total updated';
  -- Yesterday's report on the next morning is not powder.
  assert ski.detect_alerts('2026-12-02 13:05Z') = 0, 'old report ignored';
  assert (select count(*) from ski.alert_events where kind = 'powder') = 1, 'no new powder row';
end $$;
reset role;

-- Members read their own deliveries only.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000007';
do $$ begin
  assert (select count(*) from ski.alert_deliveries) = 1, 'friend sees own delivery';
  assert (select count(*) from ski.alert_events) = 2, 'members read events';
end $$;
reset role;

-- ---------------------------------------------------------------- sending

update ski.alert_deliveries set send_after = now() - interval '1 minute';
update ski.alert_deliveries set send_after = now() - interval '13 hours'
 where user_id = '00000000-0000-0000-0000-000000000007';
set role service_role;
do $$
declare ids bigint[]; n int;
begin
  select array_agg(c.id), count(*) into ids, n from ski.claim_due_deliveries(50) c;
  assert n = 3, 'three due for the owner (new, upgrade, powder); the late one skipped';
  assert (select status from ski.alert_deliveries where user_id = '00000000-0000-0000-0000-000000000007') = 'skipped', 'late delivery skipped';
  assert (select count(*) from ski.alert_deliveries where status = 'sending') = 3, 'claimed';
  assert (select count(*) from ski.claim_due_deliveries(50)) = 0, 'claimed rows are not handed out twice';
  perform ski.finish_deliveries(ids, false, 'boom');
  assert (select count(*) from ski.alert_deliveries where status = 'queued' and attempts = 1 and error = 'boom'
            and send_after > now()) = 3, 'failure requeued later';
end $$;
reset role;
-- Due again: this time the send works.
update ski.alert_deliveries set send_after = now() - interval '1 minute', status = 'queued'
 where user_id = '00000000-0000-0000-0000-000000000001';
set role service_role;
do $$
declare ids bigint[];
begin
  assert (select bool_and(target = 'owner@example.com' and channel_kind = 'email' and mountain_slug = 'whiteface')
            from ski.claim_due_deliveries(50)), 'email target resolved from the sign-in address';
  select array_agg(id) into ids from ski.alert_deliveries where status = 'sending';
  perform ski.finish_deliveries(ids, true);
  assert (select count(*) from ski.alert_deliveries where status = 'sent' and sent_at is not null and error is null) = 3, 'sent';
end $$;
reset role;

-- A delivery that keeps failing gives up after three attempts.
update ski.alert_deliveries set status = 'sending', attempts = 3
 where id = (select min(id) from ski.alert_deliveries where status = 'sent');
set role service_role;
do $$ begin
  perform ski.finish_deliveries(array[(select id from ski.alert_deliveries where status = 'sending')], false, 'still broken');
  assert (select count(*) from ski.alert_deliveries where status = 'failed') = 1, 'gives up';
end $$;
reset role;

-- ---------------------------------------------------------------- telegram

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000007';
insert into ski.telegram_link_tokens default values;
select set_config('test.tok', token, false) from ski.telegram_link_tokens;
reset role;
insert into ski.telegram_link_tokens (token, user_id, created_at)
values ('old', '00000000-0000-0000-0000-000000000001', now() - interval '2 hours');
set role service_role;
do $$ begin
  assert ski.link_telegram(current_setting('test.tok'), '12345') = 'linked', 'linked';
  assert (select target from ski.alert_channels where kind = 'telegram'
           and user_id = '00000000-0000-0000-0000-000000000007') = '12345', 'chat id stored';
  assert ski.link_telegram(current_setting('test.tok'), '12345') = 'unknown', 'code works once';
  assert ski.link_telegram('old', '1') = 'expired', 'old code';
  assert ski.link_telegram('nope', '1') = 'unknown', 'unknown code';
end $$;
reset role;

-- ---------------------------------------------------------------- unsubscribe

select set_config('test.unsub', unsubscribe_token::text, false)
  from ski.alert_channels where user_id = '00000000-0000-0000-0000-000000000001' and kind = 'email';
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  begin
    perform ski.unsubscribe_alerts(current_setting('test.unsub')::uuid);
    assert false, 'only the service role unsubscribes by token';
  exception when insufficient_privilege then null; end;
  begin
    perform ski.claim_due_deliveries(1);
    assert false, 'members cannot claim';
  exception when insufficient_privilege then null; end;
end $$;
set role service_role;
do $$ begin
  assert ski.unsubscribe_alerts(current_setting('test.unsub')::uuid) = 'email', 'unsubscribed';
  assert ski.unsubscribe_alerts(gen_random_uuid()) is null, 'unknown token does nothing';
end $$;
reset role;
do $$ begin
  assert not (select enabled from ski.alert_channels where user_id = '00000000-0000-0000-0000-000000000001' and kind = 'email'), 'channel off';
end $$;

-- ---------------------------------------------------------------- cron

do $$
declare r net.http_request_queue;
begin
  assert (select schedule from cron.job where jobname = 'ski-alerts') = '12,27,42,57 * * * *', 'cron job';
  delete from net.http_request_queue;
  perform ski.run_alerts();
  assert (select count(*) from net.http_request_queue) = 0, 'nothing due, notify not called';
  update ski.alert_deliveries set status = 'queued', send_after = now() - interval '1 minute' where status = 'failed';
  perform ski.run_alerts();
  select * into r from net.http_request_queue order by id desc limit 1;
  assert r.url = 'https://example.supabase.co/functions/v1/notify', 'notify url';
  assert r.headers ->> 'x-ingest-secret' = 's3cret', 'secret header';
end $$;

-- Rows go away with the user.
delete from auth.users where id = '00000000-0000-0000-0000-000000000007';
do $$ begin
  assert not exists (select 1 from ski.alert_channels where user_id = '00000000-0000-0000-0000-000000000007'), 'channels cascade';
  assert not exists (select 1 from ski.alert_deliveries where user_id = '00000000-0000-0000-0000-000000000007'), 'deliveries cascade';
  assert not exists (select 1 from ski.alert_settings where user_id = '00000000-0000-0000-0000-000000000007'), 'settings cascade';
end $$;
select 'SKI ALERTS TESTS PASSED';
