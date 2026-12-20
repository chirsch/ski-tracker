-- Run after ski_follows_test.sql. User 1 is ski owner, user 6 was a ski admin
-- (deleted by the follows test), user 5 has a login but no ski membership,
-- user 3 was revoked. Raises on the first failure.
\set ON_ERROR_STOP on

reset role;
insert into auth.users (id, email, email_confirmed_at)
values ('00000000-0000-0000-0000-000000000007', 'friend@example.com', now());
insert into public.app_members (app_id, user_id, role)
values ('ski', '00000000-0000-0000-0000-000000000007', 'member');
select set_config('test.wf_id', id::text, false) from ski.mountains where slug = 'whiteface';

set role authenticated;

-- A member logs, edits and deletes their own days; user id defaults to them.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  insert into ski.ski_days (mountain_id, day, rating, note)
  values (current_setting('test.wf_id')::bigint, '2026-12-20', 4, 'Pow on the Slides'),
         (current_setting('test.wf_id')::bigint, '2026-12-21', null, null);
  assert (select count(*) from ski.ski_days) = 2, 'member sees own days';
  assert (select bool_and(user_id = '00000000-0000-0000-0000-000000000001') from ski.ski_days), 'user id defaults to caller';
  begin
    insert into ski.ski_days (mountain_id, day) values (current_setting('test.wf_id')::bigint, '2026-12-20');
    assert false, 'duplicate day refused';
  exception when unique_violation then null; end;
  begin
    insert into ski.ski_days (mountain_id, day, rating) values (current_setting('test.wf_id')::bigint, '2026-12-22', 6);
    assert false, 'rating above 5 refused';
  exception when check_violation then null; end;
  begin
    insert into ski.ski_days (mountain_id, day, note) values (current_setting('test.wf_id')::bigint, '2026-12-23', repeat('x', 501));
    assert false, 'long note refused';
  exception when check_violation then null; end;
  begin
    insert into ski.ski_days (user_id, mountain_id, day)
    values ('00000000-0000-0000-0000-000000000007', current_setting('test.wf_id')::bigint, '2026-12-20');
    assert false, 'cannot log a day for someone else';
  exception when insufficient_privilege then null; end;
  update ski.ski_days set rating = 5 where day = '2026-12-21';
  assert (select rating from ski.ski_days where day = '2026-12-21') = 5, 'edit own day';
  -- Share with every member (the default is friends only; see ski_social_test).
  insert into ski.sharing (season_visibility) values ('members');
end $$;

-- Another member reads my shared days but can't change them, or hand theirs to me.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000007';
do $$ declare n int; begin
  assert (select count(*) from ski.ski_days) = 2, 'members read each other''s days';
  update ski.ski_days set note = 'hacked';
  get diagnostics n = row_count;
  assert n = 0, 'cannot edit someone else''s day';
  delete from ski.ski_days;
  get diagnostics n = row_count;
  assert n = 0, 'cannot delete someone else''s day';
  insert into ski.ski_days (mountain_id, day) values (current_setting('test.wf_id')::bigint, '2026-12-20');
  begin
    update ski.ski_days set user_id = '00000000-0000-0000-0000-000000000001'
     where user_id = '00000000-0000-0000-0000-000000000007';
    assert false, 'cannot move a day to another user';
  exception when insufficient_privilege then null; end;
  assert (select count(*) from ski.ski_days) = 3, 'sees all days';
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from ski.ski_days where note = 'hacked') = 0, 'notes unchanged';
  delete from ski.ski_days where day = '2026-12-21' and user_id = '00000000-0000-0000-0000-000000000001';
  assert (select count(*) from ski.ski_days where user_id = '00000000-0000-0000-0000-000000000001') = 1, 'delete own day';
  assert (select count(*) from ski.ski_days) = 1, 'unshared days of a non-friend stay hidden';
end $$;

-- No ski membership (never had one, or revoked): nothing to read or write.
reset role;
insert into ski.ski_days (user_id, mountain_id, day)
values ('00000000-0000-0000-0000-000000000003', current_setting('test.wf_id')::bigint, '2026-12-24');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
do $$ begin
  assert (select count(*) from ski.ski_days) = 0, 'non-member reads nothing';
  begin
    insert into ski.ski_days (mountain_id, day) values (current_setting('test.wf_id')::bigint, '2026-12-25');
    assert false, 'non-member cannot log';
  exception when insufficient_privilege then null; end;
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$ begin
  assert (select count(*) from ski.ski_days) = 0, 'revoked member cannot read old days';
  delete from ski.ski_days;
end $$;
reset role;
do $$ begin
  assert (select count(*) from ski.ski_days where user_id = '00000000-0000-0000-0000-000000000003') = 1, 'revoked member cannot delete';
end $$;

set role anon;
do $$ begin
  begin
    perform * from ski.ski_days;
    assert false, 'anon refused';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Rows go away with the user and with the mountain.
delete from auth.users where id = '00000000-0000-0000-0000-000000000007';
do $$ begin
  assert not exists (select 1 from ski.ski_days where user_id = '00000000-0000-0000-0000-000000000007'), 'cascades with user';
end $$;
-- Rolled back so later tests still have Whiteface.
begin;
delete from ski.mountains where slug = 'whiteface';
do $$ begin
  assert (select count(*) from ski.ski_days) = 0, 'cascades with mountain';
end $$;
rollback;
select 'SKI DAYS TESTS PASSED';
