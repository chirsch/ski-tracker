-- Admin alerts for access requests. Runs after ski_access_requests_test.sql:
-- user 1 is the ski owner, 23 a plain member.
\set ON_ERROR_STOP on

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-000000000024', 'newbie@example.com', now());

-- Start clean so the counts below are only this request's.
delete from ski.alert_deliveries;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000024';
select (ski.request_access('Newbie', 'Met at Whiteface')).status;
-- Editing the pending request sends nothing new.
select (ski.request_access('Newbie N', null)).status;
reset role;

do $$
declare n_admins int; n_queued int; e ski.alert_events;
begin
  select count(*) into n_admins from public.app_members where app_id = 'ski' and role in ('admin', 'owner');
  select count(*) into n_queued from ski.alert_deliveries;
  assert n_queued >= n_admins and n_admins > 0, format('one delivery per admin email at least (%s admins, %s queued)', n_admins, n_queued);
  assert not exists (select 1 from ski.alert_deliveries d join public.app_members m on m.user_id = d.user_id and m.app_id = 'ski'
                      where m.role = 'member'), 'members get nothing';
  select * into e from ski.alert_events where kind = 'access_request' order by id desc limit 1;
  assert e.mountain_id is null, 'no mountain';
  assert e.details ->> 'headline' = 'Newbie asked for access to Ski Tracker', 'headline uses the first name given';
  assert e.details -> 'lines' ->> 0 = 'newbie@example.com', 'email line';
  assert e.details -> 'lines' ->> 1 = '"Met at Whiteface"', 'note line';
  assert e.details ->> 'path' = '/admin', 'links to admin';
  assert (select count(*) from ski.alert_events where kind = 'access_request'
           and details ->> 'requester_id' = '00000000-0000-0000-0000-000000000024') = 1, 'edit sends nothing new';
end $$;

-- The sender claims it with a placeholder mountain.
update ski.alert_deliveries set send_after = now() - interval '1 minute';
do $$
declare r record;
begin
  select * into r from ski.claim_due_deliveries(200) where event_kind = 'access_request' limit 1;
  assert r.mountain_slug = '' and r.mountain_name = 'Ski Tracker', 'placeholder mountain';
  assert r.target is not null, 'has an address';
end $$;

-- Only admins can read admin-only alert events.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000023';
do $$ begin
  assert not exists (select 1 from ski.alert_events where kind = 'access_request'), 'members cannot read requests';
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  assert exists (select 1 from ski.alert_events where kind = 'access_request'), 'owner reads requests';
end $$;
do $$ begin
  begin
    perform ski.queue_access_request_alert('00000000-0000-0000-0000-000000000024');
    assert false, 'clients cannot queue alerts';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'SKI ACCESS REQUEST ALERTS TESTS PASSED';
