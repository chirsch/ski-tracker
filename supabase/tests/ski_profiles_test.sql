-- Run after ski_days_test.sql. User 1 is ski owner, user 5 has a login but
-- no ski membership; user 20 is a ski member added here. Raises on the first
-- failure.
\set ON_ERROR_STOP on

reset role;
insert into auth.users (id, email, email_confirmed_at)
values ('00000000-0000-0000-0000-000000000020', 'pat@example.com', now());
insert into public.app_members (app_id, user_id, role)
values ('ski', '00000000-0000-0000-0000-000000000020', 'member');

set role authenticated;

-- A member sets their own name; user id defaults to them.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  insert into ski.profiles (display_name) values ('Chris');
  assert (select user_id from ski.profiles) = '00000000-0000-0000-0000-000000000001', 'user id defaults to caller';
  begin
    insert into ski.profiles (display_name) values ('Again');
    assert false, 'one name per member';
  exception when unique_violation then null; end;
  begin
    update ski.profiles set display_name = '   ';
    assert false, 'blank name refused';
  exception when check_violation then null; end;
  begin
    update ski.profiles set display_name = repeat('x', 41);
    assert false, 'long name refused';
  exception when check_violation then null; end;
  begin
    insert into ski.profiles (user_id, display_name)
    values ('00000000-0000-0000-0000-000000000020', 'Not me');
    assert false, 'cannot name someone else';
  exception when insufficient_privilege then null; end;
  update ski.profiles set display_name = 'Chris H';
  assert (select display_name from ski.profiles) = 'Chris H', 'edit own name';
end $$;

-- Another member reads it but can't change or delete it.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000020';
do $$ declare n int; begin
  assert (select display_name from ski.profiles) = 'Chris H', 'members read names';
  update ski.profiles set display_name = 'hacked';
  get diagnostics n = row_count;
  assert n = 0, 'cannot edit someone else''s name';
  delete from ski.profiles;
  get diagnostics n = row_count;
  assert n = 0, 'cannot delete someone else''s name';
  insert into ski.profiles (display_name) values ('Pat');
  assert (select count(*) from ski.profiles) = 2, 'sees all names';
end $$;

-- No ski membership: nothing to read or write.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
do $$ begin
  assert (select count(*) from ski.profiles) = 0, 'non-member reads nothing';
  begin
    insert into ski.profiles (display_name) values ('Outsider');
    assert false, 'non-member cannot add a name';
  exception when insufficient_privilege then null; end;
end $$;

set role anon;
do $$ begin
  begin
    perform 1 from ski.profiles;
    assert false, 'anon cannot read names';
  exception when insufficient_privilege then null; end;
end $$;

reset role;
set request.jwt.claim.sub = '';
delete from auth.users where id = '00000000-0000-0000-0000-000000000020';
do $$ begin
  assert (select count(*) from ski.profiles) = 1, 'name goes with the user';
end $$;
delete from ski.profiles;
select 'ski profiles tests passed';
