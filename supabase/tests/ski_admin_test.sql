-- Run after ski_schema_test.sql. User 1 is ski owner, user 3 a ski member,
-- user 5 has a login but no ski membership. Raises on the first failure.
\set ON_ERROR_STOP on

-- Make user 3's friend an admin so the admin (not just owner) paths are covered.
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-000000000006','admin@example.com', now());
insert into public.app_members (app_id, user_id, role) values ('ski','00000000-0000-0000-0000-000000000006','admin');

set role authenticated;

-- A plain member: no member list, no invites, no revokes, no mountain changes.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$ begin
  begin
    perform * from ski.list_members();
    assert false, 'member cannot list members';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.app_invites (app_id, email, role) values ('ski', 'friend@example.com', 'member');
    assert false, 'member cannot invite';
  exception when insufficient_privilege then null; end;
  delete from public.app_members where app_id = 'ski' and user_id = '00000000-0000-0000-0000-000000000006';
  assert (select count(*) from public.app_members where app_id = 'ski') = 1, 'member sees only own row';
  begin
    insert into ski.mountains (slug, name, region, state, lat, lon, base_elev_ft, summit_elev_ft, conditions_url, adapter)
    values ('mad-river-glen', 'Mad River Glen', 'Northeast', 'VT', 44.2025, -72.9175, 1600, 3637, 'https://www.madriverglen.com', 'orda');
    assert false, 'member cannot add mountains';
  exception when insufficient_privilege then null; end;
end $$;

-- Non-member.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
do $$ begin
  begin
    perform * from ski.list_members();
    assert false, 'non-member cannot list members';
  exception when insufficient_privilege then null; end;
end $$;

-- Admin: lists members with emails, invites, adds and toggles mountains, revokes members.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000006';
do $$ begin
  assert (select count(*) from ski.list_members()) = 4, 'admin lists every ski member';
  assert (select email from ski.list_members() where role = 'owner') = 'owner@example.com', 'emails come back';
  assert (select role from ski.list_members() limit 1) = 'owner', 'owners first';

  insert into public.app_invites (app_id, email, role) values ('ski', 'Friend@Example.com', 'member');
  assert (select count(*) from public.app_invites where app_id = 'ski' and accepted_at is null and email = 'friend@example.com') = 1, 'admin invites';
  begin
    insert into public.app_invites (app_id, email, role) values ('ski', 'boss@example.com', 'owner');
    assert false, 'admin cannot invite an owner';
  exception when insufficient_privilege then null; end;

  insert into ski.mountains (slug, name, region, state, lat, lon, base_elev_ft, summit_elev_ft, conditions_url, adapter)
  values ('mad-river-glen', 'Mad River Glen', 'Northeast', 'VT', 44.2025, -72.9175, 1600, 3637, 'https://www.madriverglen.com', 'orda');
  update ski.mountains set active = false where slug = 'mad-river-glen';
  assert not (select active from ski.mountains where slug = 'mad-river-glen'), 'admin toggles active';

  delete from public.app_members where app_id = 'ski' and user_id = '00000000-0000-0000-0000-000000000001';
  assert exists (select 1 from public.app_members where app_id = 'ski' and user_id = '00000000-0000-0000-0000-000000000001'), 'admin cannot revoke the owner';
  delete from public.app_members where app_id = 'ski' and user_id = '00000000-0000-0000-0000-000000000003';
  assert not exists (select 1 from public.app_members where app_id = 'ski' and user_id = '00000000-0000-0000-0000-000000000003'), 'admin revokes a member';

  delete from public.app_invites where app_id = 'ski' and email = 'friend@example.com';
  assert not exists (select 1 from public.app_invites where email = 'friend@example.com'), 'admin cancels an invite';
end $$;

-- Only ski rows come back, even for someone who is admin of another app too.
reset role;
insert into public.app_members (app_id, user_id, role) values ('mixtionary','00000000-0000-0000-0000-000000000006','admin') on conflict do nothing;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000006';
do $$ begin
  assert (select count(*) from ski.list_members()) = 3, 'only ski members listed';
end $$;

reset role; set role anon;
do $$ begin
  begin
    perform * from ski.list_members();
    assert false, 'anon refused';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'SKI ADMIN TESTS PASSED';
