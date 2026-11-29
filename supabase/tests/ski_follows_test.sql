-- Run after ski_admin_test.sql. User 1 is ski owner, user 6 a ski admin,
-- user 5 has a login but no ski membership, user 3 was revoked. Raises on the
-- first failure.
\set ON_ERROR_STOP on

-- Non-members can't read ski.mountains, so look the id up first.
select set_config('test.gore_id', id::text, false) from ski.mountains where slug = 'gore';
set role authenticated;

-- A member follows two mountains; the user id defaults to the caller.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  insert into ski.follows (mountain_id) select id from ski.mountains where slug in ('whiteface', 'gore');
  assert (select count(*) from ski.follows) = 2, 'member sees own follows';
  assert (select bool_and(user_id = '00000000-0000-0000-0000-000000000001') from ski.follows), 'user id defaults to caller';
  begin
    insert into ski.follows (mountain_id) select id from ski.mountains where slug = 'gore';
    assert false, 'duplicate follow refused';
  exception when unique_violation then null; end;
  begin
    insert into ski.follows (user_id, mountain_id)
    select '00000000-0000-0000-0000-000000000006', id from ski.mountains where slug = 'belleayre';
    assert false, 'cannot follow for someone else';
  exception when insufficient_privilege then null; end;
end $$;

-- Another member only sees and removes their own rows.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000006';
do $$ begin
  assert (select count(*) from ski.follows) = 0, 'no one else''s follows visible';
  insert into ski.follows (mountain_id) select id from ski.mountains where slug = 'belleayre';
  delete from ski.follows where mountain_id in (select id from ski.mountains where slug in ('whiteface', 'gore'));
  assert (select count(*) from ski.follows) = 1, 'sees own follow';
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from ski.follows) = 2, 'other member could not delete my follows';
  delete from ski.follows where mountain_id = (select id from ski.mountains where slug = 'gore');
  assert (select count(*) from ski.follows) = 1, 'unfollow';
end $$;

-- No ski membership (never had one, or revoked): nothing to read or write.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
do $$ begin
  begin
    insert into ski.follows (mountain_id) values (current_setting('test.gore_id')::bigint);
    assert false, 'non-member cannot follow';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
insert into ski.follows (user_id, mountain_id)
select '00000000-0000-0000-0000-000000000003', id from ski.mountains where slug = 'gore';
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$ begin
  assert (select count(*) from ski.follows) = 0, 'revoked member cannot read old follows';
  delete from ski.follows;
end $$;
reset role;
do $$ begin
  assert (select count(*) from ski.follows where user_id = '00000000-0000-0000-0000-000000000003') = 1, 'revoked member cannot delete';
end $$;

set role anon;
do $$ begin
  begin
    perform * from ski.follows;
    assert false, 'anon refused';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Rows go away with the mountain and with the user.
delete from ski.mountains where slug = 'gore';
delete from auth.users where id = '00000000-0000-0000-0000-000000000006';
do $$ begin
  assert not exists (select 1 from ski.follows where user_id in ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000006')), 'cascades';
  assert (select count(*) from ski.follows) = 1, 'other follows kept';
end $$;
select 'SKI FOLLOWS TESTS PASSED';
