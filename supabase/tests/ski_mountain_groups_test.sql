-- Runs last. Earlier tests delete some mountains, so member counts are taken
-- relative to the seeded mountains that remain. User 1 is ski owner, user 5
-- has a login but no ski membership. Raises on the first failure.
\set ON_ERROR_STOP on

insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-000000000012','groups@example.com', now());
insert into public.app_members (app_id, user_id, role) values ('ski','00000000-0000-0000-0000-000000000012','member');

do $$ begin
  assert (select array_agg(slug order by sort) from ski.mountain_groups) = array['ski3', 'epic', 'ikon', 'indy'], 'four passes seeded';
  -- Earlier tests delete and re-add ORDA mountains, so only check Ski3 holds nothing else.
  assert not exists (select 1 from ski.mountain_group_members gm join ski.mountain_groups g on g.id = gm.group_id
                     join ski.mountains m on m.id = gm.mountain_id
                     where g.slug = 'ski3' and m.slug not in ('belleayre', 'whiteface', 'gore')), 'Ski3 holds only ORDA mountains';
  assert (select count(*) from ski.mountain_group_members gm join ski.mountain_groups g on g.id = gm.group_id where g.slug = 'epic')
    = (select count(*) from ski.mountains where adapter = 'vail'), 'Epic holds the Vail mountains';
  assert (select count(*) from ski.mountain_group_members gm join ski.mountain_groups g on g.id = gm.group_id where g.slug = 'ikon')
    = (select count(*) from ski.mountains where adapter in ('powdr', 'alterra', 'boyne')), 'Ikon holds the Powdr, Alterra and Boyne mountains';
  -- Indy: every mountain on an Indy adapter, plus ORDA's Allied resorts and nothing else.
  assert not exists (select 1 from ski.mountains m
                      where m.adapter in ('propsnow', 'bolton', 'burke', 'cannon', 'smuggs', 'magic', 'lumiplan')
                        and not exists (select 1 from ski.mountain_group_members gm join ski.mountain_groups g on g.id = gm.group_id
                                         where g.slug = 'indy' and gm.mountain_id = m.id)), 'Indy holds its resorts';
  assert not exists (select 1 from ski.mountain_group_members gm join ski.mountain_groups g on g.id = gm.group_id
                     join ski.mountains m on m.id = gm.mountain_id
                     where g.slug = 'indy' and m.adapter not in ('propsnow', 'bolton', 'burke', 'cannon', 'smuggs', 'magic', 'lumiplan')
                       and m.slug not in ('belleayre', 'whiteface', 'gore')), 'Indy holds nothing else';
  begin
    insert into ski.mountain_groups (slug, name) values ('following', 'Clash');
    assert false, 'reserved slug refused';
  exception when check_violation then null; end;
end $$;

set role authenticated;

-- A member reads but can't change anything.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000012';
do $$ begin
  assert (select count(*) from ski.mountain_groups) = 4, 'member reads groups';
  assert (select count(*) from ski.mountain_group_members) > 0, 'member reads members';
  begin
    insert into ski.mountain_groups (slug, name) values ('indy', 'Indy Pass');
    assert false, 'member cannot add a group';
  exception when insufficient_privilege then null; end;
  update ski.mountain_groups set name = 'Changed';
  delete from ski.mountain_group_members;
  delete from ski.mountain_groups;
end $$;
reset role;
do $$ begin
  assert (select count(*) from ski.mountain_groups) = 4, 'member delete did nothing';
  assert not exists (select 1 from ski.mountain_groups where name = 'Changed'), 'member update did nothing';
  assert (select count(*) from ski.mountain_group_members) > 0, 'member could not remove members';
end $$;
set role authenticated;

-- An admin adds a group with a member, renames it and removes it.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  insert into ski.mountain_groups (slug, name, kind) values ('catskills', 'Catskills', 'region');
  insert into ski.mountain_group_members (group_id, mountain_id)
  select g.id, m.id from ski.mountain_groups g, ski.mountains m where g.slug = 'catskills' and m.slug = 'belleayre';
  update ski.mountain_groups set name = 'The Catskills' where slug = 'catskills';
  assert (select name from ski.mountain_groups where slug = 'catskills') = 'The Catskills', 'admin edits';
  delete from ski.mountain_groups where slug = 'catskills';
  assert not exists (select 1 from ski.mountain_group_members gm
                     where not exists (select 1 from ski.mountain_groups g where g.id = gm.group_id)), 'members cascade';
end $$;

-- No ski membership: nothing visible.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
do $$ begin
  assert (select count(*) from ski.mountain_groups) = 0, 'non-member reads no groups';
  assert (select count(*) from ski.mountain_group_members) = 0, 'non-member reads no members';
end $$;
reset role;

set role anon;
do $$ begin
  begin
    perform * from ski.mountain_groups;
    assert false, 'anon refused';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'SKI MOUNTAIN GROUPS TESTS PASSED';
