-- Run after stub_supabase.sql and the migration. Raises on the first failure.
\set ON_ERROR_STOP on
-- Existing Mixtionary user (created before the migration) was backfilled.
do $$ begin assert (select count(*) from public.app_members where app_id='mixtionary') = 1, 'backfill'; end $$;

insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-000000000002','mix@example.com', now());
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ('00000000-0000-0000-0000-000000000003','ski@example.com', now(), '{"app":"ski"}');
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-000000000004','both@example.com', now());

do $$ begin
  assert exists (select 1 from public.profiles where id='00000000-0000-0000-0000-000000000002'), 'untagged signup gets profile';
  assert not exists (select 1 from public.profiles where id='00000000-0000-0000-0000-000000000003'), 'ski signup gets no profile';
  assert not exists (select 1 from public.app_members where user_id='00000000-0000-0000-0000-000000000003'), 'ski signup gets no membership';
end $$;

-- Seed ski owner = user 1, invites for users 3 and 4.
insert into public.app_members values ('ski','00000000-0000-0000-0000-000000000001','owner', now());
insert into public.app_invites (app_id, email, role) values ('ski','SKI@example.com','member'), ('ski','both@example.com','member');

-- Non-member sees nothing and cannot self-grant.
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$ begin
  assert not public.has_app_access('ski'), 'no access before claim';
  assert (select count(*) from public.app_invites) = 0, 'non-admin cannot read invites';
  begin
    insert into public.app_members values ('ski','00000000-0000-0000-0000-000000000003','owner', now());
    assert false, 'self-grant should fail';
  exception when insufficient_privilege then null; end;
end $$;
select public.claim_invites();
do $$ begin
  assert public.has_app_access('ski'), 'access after claim (citext email match)';
  assert not public.has_app_access('ski','admin'), 'member is not admin';
  assert (select count(*) from public.app_members) = 1, 'member sees only own membership';
end $$;

-- Owner can see and manage everyone.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  assert public.has_app_access('ski','owner'), 'owner';
  assert (select count(*) from public.app_members where app_id='ski') = 2, 'owner sees ski members';
end $$;

-- User 4 claims ski too, then has Mixtionary data.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
select public.claim_invites();
reset role;
insert into public.drinks (created_by, visibility) values ('00000000-0000-0000-0000-000000000004','public'), ('00000000-0000-0000-0000-000000000004','private');
insert into public.pantry_items (user_id) values ('00000000-0000-0000-0000-000000000004');
insert into public.tool_lists (created_by) values ('00000000-0000-0000-0000-000000000004');
insert into public.drink_makes (user_id) values ('00000000-0000-0000-0000-000000000004');
insert into public.search_logs (user_id) values ('00000000-0000-0000-0000-000000000004');

-- Shared user deletes their Mixtionary account: login and ski access survive.
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
select public.delete_account();
reset role;
do $$ declare u uuid := '00000000-0000-0000-0000-000000000004'; begin
  assert exists (select 1 from auth.users where id=u), 'login kept';
  assert exists (select 1 from public.app_members where user_id=u and app_id='ski'), 'ski access kept';
  assert not exists (select 1 from public.app_members where user_id=u and app_id='mixtionary'), 'mixtionary membership removed';
  assert not exists (select 1 from public.profiles where id=u), 'profile deleted';
  assert not exists (select 1 from public.drink_makes where user_id=u), 'makes cascade via profile';
  assert not exists (select 1 from public.pantry_items where user_id=u), 'cascade table cleared';
  assert (select count(*) from public.drinks where created_by is null and visibility='public') = 1, 'public drink kept, set default';
  assert not exists (select 1 from public.drinks where visibility='private'), 'private drink deleted';
  assert (select created_by from public.tool_lists limit 1) is null, 'set null applied';
  assert (select user_id from public.search_logs limit 1) is null, 'search anonymized';
end $$;

-- Mixtionary-only user deletes their account: login is gone, as before.
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
select public.delete_account();
reset role;
do $$ begin assert not exists (select 1 from auth.users where id='00000000-0000-0000-0000-000000000002'), 'mixtionary-only login deleted'; end $$;
select 'ALL TESTS PASSED';
