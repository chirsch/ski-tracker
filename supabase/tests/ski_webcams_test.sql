-- Runs last. Earlier tests delete some mountains, so counts are taken
-- relative to whatever seeded rows remain. Needs Whiteface. User 1 is ski
-- owner, user 5 has a login but no ski membership. Raises on the first failure.
\set ON_ERROR_STOP on

-- A plain ski member for the read-only checks.
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-000000000011','cam@example.com', now());
insert into public.app_members (app_id, user_id, role) values ('ski','00000000-0000-0000-0000-000000000011','member');

do $$ begin
  assert (select count(*) from ski.mountain_webcams w join ski.mountains m on m.id = w.mountain_id where m.slug = 'whiteface') = 3, 'whiteface seeded';
  assert (select count(*) from ski.mountain_webcams w join ski.mountains m on m.id = w.mountain_id where m.slug in ('belleayre', 'gore'))
    = (select count(*) from ski.mountains where slug in ('belleayre', 'gore')), 'one seed per other ORDA mountain';
  assert (select count(*) from ski.mountains where adapter = 'vail') <> 7
     or (select count(*) from ski.mountain_webcams w join ski.mountains m on m.id = w.mountain_id where m.adapter = 'vail') = 26,
     'vail webcams seeded';
  assert not exists (select 1 from ski.mountains m where m.adapter = 'vail'
                      and not exists (select 1 from ski.mountain_webcams w where w.mountain_id = m.id)), 'every vail mountain has cams';
  assert (select count(*) from ski.mountain_webcams w join ski.mountains m on m.id = w.mountain_id where m.slug = 'mount-snow') = 5
     or not exists (select 1 from ski.mountains where slug = 'mount-snow'), 'mount snow has five cams';
  assert not exists (select 1 from ski.mountain_webcams where image_url is not null), 'seeds are links only';
end $$;
select set_config('test.cams', count(*)::text, false) from ski.mountain_webcams;

set role authenticated;

-- A member reads but can't change anything.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000011';
do $$ begin
  assert (select count(*) from ski.mountain_webcams) = current_setting('test.cams')::int, 'member reads webcams';
  begin
    insert into ski.mountain_webcams (mountain_id, label, page_url)
    select id, 'Nope', 'https://example.com/' from ski.mountains where slug = 'whiteface';
    assert false, 'member cannot add';
  exception when insufficient_privilege then null; end;
  update ski.mountain_webcams set label = 'Changed';
  delete from ski.mountain_webcams;
end $$;
reset role;
do $$ begin
  assert (select count(*) from ski.mountain_webcams) = current_setting('test.cams')::int, 'member delete did nothing';
  assert not exists (select 1 from ski.mountain_webcams where label = 'Changed'), 'member update did nothing';
end $$;
set role authenticated;

-- An admin adds, edits, reorders and removes.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  insert into ski.mountain_webcams (mountain_id, label, page_url, image_url, sort)
  select id, 'Test cam', 'https://example.com/cams', 'https://example.com/cam.jpg', 9 from ski.mountains where slug = 'whiteface';
  update ski.mountain_webcams set sort = 0 where label = 'Test cam';
  update ski.mountain_webcams set label = 'Test cam 2' where label = 'Test cam';
  assert (select sort from ski.mountain_webcams where label = 'Test cam 2') = 0, 'admin edits';
  begin
    insert into ski.mountain_webcams (mountain_id, label, page_url)
    select id, 'Bad', 'javascript:alert(1)' from ski.mountains where slug = 'whiteface';
    assert false, 'non-http page url refused';
  exception when check_violation then null; end;
  begin
    insert into ski.mountain_webcams (mountain_id, label, page_url, image_url)
    select id, 'Bad', 'https://example.com/', 'http://example.com/cam.jpg' from ski.mountains where slug = 'whiteface';
    assert false, 'non-https image refused';
  exception when check_violation then null; end;
  begin
    insert into ski.mountain_webcams (mountain_id, label, page_url)
    select id, '  ', 'https://example.com/' from ski.mountains where slug = 'whiteface';
    assert false, 'blank label refused';
  exception when check_violation then null; end;
  delete from ski.mountain_webcams where label = 'Test cam 2';
  assert (select count(*) from ski.mountain_webcams) = current_setting('test.cams')::int, 'admin deletes';
end $$;

-- No ski membership: nothing visible.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
do $$ begin
  assert (select count(*) from ski.mountain_webcams) = 0, 'non-member reads nothing';
end $$;
reset role;

set role anon;
do $$ begin
  begin
    perform * from ski.mountain_webcams;
    assert false, 'anon refused';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Webcams go away with their mountain.
delete from ski.mountains where slug = 'whiteface';
do $$ begin
  assert (select count(*) from ski.mountain_webcams) = current_setting('test.cams')::int - 3, 'cascade on mountain delete';
end $$;
select 'SKI WEBCAMS TESTS PASSED';
