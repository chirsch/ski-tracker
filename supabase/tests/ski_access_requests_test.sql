-- Access requests. Runs after the other tests: user 1 is the ski owner.
-- Users 21 and 22 have logins but no ski membership; 23 is a plain member.
\set ON_ERROR_STOP on

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-000000000021', 'asker@example.com', now()),
  ('00000000-0000-0000-0000-000000000022', 'other@example.com', now()),
  ('00000000-0000-0000-0000-000000000023', 'member23@example.com', now());
insert into public.app_members (app_id, user_id, role) values ('ski', '00000000-0000-0000-0000-000000000023', 'member');

set role authenticated;

-- A non-member asks, edits, and sees only their own request.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000021';
do $$ declare r ski.access_requests; begin
  r := ski.request_access('  Sam  ', 'Ski buddy from Gore');
  assert r.status = 'pending' and r.name = 'Sam' and r.email = 'asker@example.com', 'request made';
  r := ski.request_access('Sam K', '');
  assert r.name = 'Sam K' and r.note is null, 'pending request can be edited';
  begin
    perform ski.request_access('', null);
    assert false, 'name required';
  exception when invalid_parameter_value then null; end;
  begin
    perform ski.request_access('Sam', repeat('x', 501));
    assert false, 'note capped';
  exception when invalid_parameter_value then null; end;
  begin
    perform * from ski.list_access_requests();
    assert false, 'non-admin cannot list';
  exception when insufficient_privilege then null; end;
  begin
    perform ski.decide_access_request('00000000-0000-0000-0000-000000000021', true);
    assert false, 'cannot approve yourself';
  exception when insufficient_privilege then null; end;
  begin
    insert into ski.access_requests (user_id, email, name) values ('00000000-0000-0000-0000-000000000021', 'x', 'x');
    assert false, 'no direct writes';
  exception when insufficient_privilege then null; end;
  assert not public.has_app_access('ski'), 'asking grants nothing';
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000022';
do $$ begin
  perform ski.request_access('Other', null);
  assert (select count(*) from ski.access_requests) = 1, 'requesters see only their own';
end $$;

-- A member has nothing to request and can't see requests.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000023';
do $$ begin
  begin
    perform ski.request_access('Member', null);
    assert false, 'members cannot request';
  exception when unique_violation then null; end;
  assert (select count(*) from ski.access_requests) = 0, 'members see no requests';
end $$;

-- The owner lists, approves one and declines the other.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from ski.list_access_requests()) = 2, 'owner lists pending';
  assert (select name from ski.list_access_requests() limit 1) = 'Sam K', 'oldest first';
  assert ski.decide_access_request('00000000-0000-0000-0000-000000000021', true), 'approve';
  assert not ski.decide_access_request('00000000-0000-0000-0000-000000000021', false), 'already decided';
  assert ski.decide_access_request('00000000-0000-0000-0000-000000000022', false), 'decline';
  assert (select count(*) from ski.list_access_requests()) = 0, 'none pending';
  assert (select role from public.app_members where app_id = 'ski' and user_id = '00000000-0000-0000-0000-000000000021') = 'member', 'approved is a member';
  assert not exists (select 1 from public.app_members where user_id = '00000000-0000-0000-0000-000000000022'), 'declined is not';
  assert (select decided_by from ski.access_requests where user_id = '00000000-0000-0000-0000-000000000022') = '00000000-0000-0000-0000-000000000001', 'decider recorded';
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000021';
do $$ begin
  assert public.has_app_access('ski'), 'approved user gets in';
end $$;

-- A declined request stays declined.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000022';
do $$ declare r ski.access_requests; begin
  r := ski.request_access('Other again', 'please');
  assert r.status = 'declined' and r.name = 'Other', 'declined is final';
end $$;

-- Anon can't touch any of it.
reset role;
set role anon;
do $$ begin
  begin
    perform ski.request_access('Anon', null);
    assert false, 'anon refused';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'SKI ACCESS REQUESTS TESTS PASSED';
