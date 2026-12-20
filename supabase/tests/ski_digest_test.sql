-- Tests for 20261221000000_ski_digest.sql. Runs last. User 1 is the ski
-- owner; user 30 is a ski member made here; user 31 has a login but no ski
-- membership. Raises on the first failure.
\set ON_ERROR_STOP on

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-000000000030', 'digest@example.com', now()),
  ('00000000-0000-0000-0000-000000000031', 'outsider31@example.com', now());
insert into public.app_members (app_id, user_id, role) values ('ski', '00000000-0000-0000-0000-000000000030', 'member');
delete from ski.digest_settings;
select set_config('test.wf', (select id::text from ski.mountains where active order by id limit 1), false);

-- ---------------------------------------------------------------- RLS and grants

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000030';
do $$ begin
  insert into ski.follows (mountain_id) values (current_setting('test.wf')::bigint) on conflict do nothing;
  insert into ski.digest_settings (enabled, days, send_hour) values (true, '{0,6}', 7);
  assert (select count(*) from ski.digest_settings) = 1, 'sees own row';
  update ski.digest_settings set send_hour = 8;
  update ski.digest_settings set send_hour = 7;
  begin
    update ski.digest_settings set last_sent_on = current_date;
    assert false, 'last_sent_on is server-side';
  exception when insufficient_privilege then null; end;
  begin
    update ski.digest_settings set unsubscribe_token = gen_random_uuid();
    assert false, 'token is server-side';
  exception when insufficient_privilege then null; end;
  begin
    update ski.digest_settings set send_hour = 3;
    assert false, 'send hour is checked';
  exception when check_violation then null; end;
  begin
    update ski.digest_settings set days = '{7}';
    assert false, 'days are checked';
  exception when check_violation then null; end;
  begin
    perform ski.claim_due_digests();
    assert false, 'clients cannot claim';
  exception when insufficient_privilege then null; end;
  begin
    perform ski.unsubscribe_digest(gen_random_uuid());
    assert false, 'clients cannot call unsubscribe directly';
  exception when insufficient_privilege then null; end;
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from ski.digest_settings) = 0, 'cannot see another member''s row';
  update ski.digest_settings set enabled = false;
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000031';
do $$ begin
  assert (select count(*) from ski.digest_settings) = 0, 'outsider sees nothing';
  begin
    insert into ski.digest_settings (enabled) values (true);
    assert false, 'outsiders cannot opt in';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
do $$ begin
  assert (select enabled from ski.digest_settings where user_id = '00000000-0000-0000-0000-000000000030'), 'owner could not switch it off';
end $$;

set role anon;
do $$ begin
  begin
    perform 1 from ski.digest_settings;
    assert false, 'anon has no access';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ---------------------------------------------------------------- who is due
-- 2026-12-20 is a Sunday. 12:30Z is 7:30 AM Eastern.

-- An outsider's row (made by the service role) is never due.
insert into ski.digest_settings (user_id, enabled, days, send_hour)
values ('00000000-0000-0000-0000-000000000031', true, '{0,1,2,3,4,5,6}', 5);

do $$
declare r record; n int;
begin
  -- Before the hour, nothing.
  assert (select count(*) from ski.digests_due('2026-12-20 11:59Z')) = 0, 'not before 7 AM';
  -- A weekday that isn't picked, nothing.
  assert (select count(*) from ski.digests_due('2026-12-21 12:30Z')) = 0, 'not on Monday';
  -- More than 2 hours late, nothing.
  assert (select count(*) from ski.digests_due('2026-12-20 15:00Z')) = 0, 'not after 9:59 AM';
  assert (select count(*) from ski.digests_due('2026-12-20 14:59Z')) = 1, 'still at 9:59 AM';

  select * into r from ski.claim_due_digests('2026-12-20 12:30Z');
  assert r.user_id = '00000000-0000-0000-0000-000000000030', 'the member is due';
  assert r.email = 'digest@example.com', 'with their email';
  assert r.mountain_ids = array[current_setting('test.wf')::bigint], 'followed mountains by default';
  assert r.local_date = '2026-12-20', 'Eastern date';
  assert r.skip_quiet, 'skip quiet by default';

  -- Claimed, so a second run in the same hour gets nothing.
  select count(*) into n from ski.claim_due_digests('2026-12-20 12:45Z');
  assert n = 0, 'one email a day';

  -- A failed send is released and comes back.
  perform ski.release_digest('00000000-0000-0000-0000-000000000030', '2026-12-20');
  select count(*) into n from ski.claim_due_digests('2026-12-20 13:20Z');
  assert n = 1, 'released claim is due again';

  -- Next Saturday it's due again.
  assert (select count(*) from ski.digests_due('2026-12-26 12:20Z')) = 1, 'due next Saturday';

  -- A pick replaces the follows.
  update ski.digest_settings set mountain_ids = '{999}' where user_id = '00000000-0000-0000-0000-000000000030';
  select * into r from ski.digest_for_user('00000000-0000-0000-0000-000000000030');
  assert r.mountain_ids = '{999}', 'picked mountains';
  assert r.unsubscribe_token is not null, 'has a token';

  -- digest_for_user works without a row (test send before saving), members only.
  select * into r from ski.digest_for_user('00000000-0000-0000-0000-000000000001');
  assert r.user_id is not null and r.unsubscribe_token is null and r.skip_quiet, 'owner without a row';
  assert not exists (select 1 from ski.digest_for_user('00000000-0000-0000-0000-000000000031')), 'outsider gets nothing';
end $$;

-- Unsubscribe turns off that row only.
do $$
declare t uuid;
begin
  select unsubscribe_token into t from ski.digest_settings where user_id = '00000000-0000-0000-0000-000000000030';
  assert ski.unsubscribe_digest(t), 'token works';
  assert not (select enabled from ski.digest_settings where user_id = '00000000-0000-0000-0000-000000000030'), 'off';
  assert (select enabled from ski.digest_settings where user_id = '00000000-0000-0000-0000-000000000031'), 'others untouched';
  assert not ski.unsubscribe_digest(gen_random_uuid()), 'unknown token';
end $$;

-- ---------------------------------------------------------------- cron

do $$ begin
  assert exists (select 1 from cron.job where jobname = 'ski-digest' and schedule = '20 * * * *'), 'cron job';
  -- Nobody is due now (the member is off), so no call goes out.
  assert ski.run_digest() >= 0, 'runs';
end $$;

select 'ski_digest_test passed';
