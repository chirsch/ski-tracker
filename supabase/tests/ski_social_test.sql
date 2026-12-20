-- Friends, sharing and challenges. Run after the other ski tests. User 1 is
-- ski owner; users 30-32 are ski members added here; user 33 has a login but
-- no ski membership. Raises on the first failure.
\set ON_ERROR_STOP on

reset role;
delete from ski.sharing;
delete from ski.ski_days;
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-000000000030', 'amy@example.com', now()),
  ('00000000-0000-0000-0000-000000000031', 'ben@example.com', now()),
  ('00000000-0000-0000-0000-000000000032', 'cat@example.com', now()),
  ('00000000-0000-0000-0000-000000000033', 'outsider@example.com', now());
insert into public.app_members (app_id, user_id, role) values
  ('ski', '00000000-0000-0000-0000-000000000030', 'member'),
  ('ski', '00000000-0000-0000-0000-000000000031', 'member'),
  ('ski', '00000000-0000-0000-0000-000000000032', 'member');
select set_config('test.wf_id', id::text, false) from ski.mountains where slug = 'killington';
select set_config('test.gore_id', id::text, false) from ski.mountains where slug = 'stowe';
-- Days: Amy 3 (2 at Killington), Ben 1, Cat 2.
insert into ski.ski_days (user_id, mountain_id, day) values
  ('00000000-0000-0000-0000-000000000030', current_setting('test.wf_id')::bigint, '2026-12-20'),
  ('00000000-0000-0000-0000-000000000030', current_setting('test.wf_id')::bigint, '2026-12-21'),
  ('00000000-0000-0000-0000-000000000030', current_setting('test.gore_id')::bigint, '2026-12-22'),
  ('00000000-0000-0000-0000-000000000031', current_setting('test.gore_id')::bigint, '2026-12-20'),
  ('00000000-0000-0000-0000-000000000032', current_setting('test.wf_id')::bigint, '2026-12-20'),
  ('00000000-0000-0000-0000-000000000032', current_setting('test.wf_id')::bigint, '2027-01-15');

set role authenticated;

-- Default sharing is friends: strangers see nothing but their own days.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000031';
do $$ begin
  assert (select count(*) from ski.ski_days) = 1, 'non-friend sees only own days';
end $$;

-- Amy asks Ben; Ben can't accept on Amy's behalf, Amy can't accept her own.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000030';
do $$ declare n int; begin
  insert into ski.friendships (addressee) values ('00000000-0000-0000-0000-000000000031');
  assert (select requester from ski.friendships) = '00000000-0000-0000-0000-000000000030', 'requester defaults to caller';
  begin
    insert into ski.friendships (addressee) values ('00000000-0000-0000-0000-000000000030');
    assert false, 'cannot friend yourself';
  exception when check_violation then null; end;
  begin
    insert into ski.friendships (addressee) values ('00000000-0000-0000-0000-000000000033');
    assert false, 'cannot friend a non-member';
  exception when insufficient_privilege then null; end;
  begin
    insert into ski.friendships (addressee, status) values ('00000000-0000-0000-0000-000000000032', 'accepted');
    assert false, 'cannot insert an accepted friendship';
  exception when insufficient_privilege then null; end;
  begin
    insert into ski.friendships (requester, addressee) values ('00000000-0000-0000-0000-000000000032', '00000000-0000-0000-0000-000000000031');
    assert false, 'cannot ask on someone else''s behalf';
  exception when insufficient_privilege then null; end;
  update ski.friendships set status = 'accepted';
  get diagnostics n = row_count;
  assert n = 0, 'requester cannot accept';
  begin
    update ski.friendships set addressee = '00000000-0000-0000-0000-000000000032';
    assert false, 'cannot change the pair';
  exception when insufficient_privilege then null; end;
end $$;

-- Ben can't send a second request the other way; he accepts.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000031';
do $$ begin
  begin
    insert into ski.friendships (addressee) values ('00000000-0000-0000-0000-000000000030');
    assert false, 'one row per pair';
  exception when unique_violation then null; end;
  assert (select count(*) from ski.ski_days) = 1, 'pending request shares nothing';
  update ski.friendships set status = 'accepted', responded_at = now();
  assert (select status from ski.friendships) = 'accepted', 'addressee accepts';
  assert (select count(*) from ski.ski_days) = 4, 'friends read each other''s days';
  assert ski.is_friend('00000000-0000-0000-0000-000000000030'), 'is_friend';
  assert not ski.is_friend('00000000-0000-0000-0000-000000000032'), 'not friends with Cat';
end $$;

-- Cat sees neither; others can't read Amy and Ben's friendship.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000032';
do $$ begin
  assert (select count(*) from ski.friendships) = 0, 'friendships are private to the pair';
  assert (select count(*) from ski.ski_days) = 2, 'Cat sees own days only';
end $$;

-- Amy shares with all members, then with nobody.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000030';
do $$ begin
  insert into ski.sharing (season_visibility) values ('members');
  begin
    insert into ski.sharing (user_id, season_visibility) values ('00000000-0000-0000-0000-000000000032', 'members');
    assert false, 'cannot set someone else''s sharing';
  exception when insufficient_privilege then null; end;
  begin
    update ski.sharing set season_visibility = 'everyone';
    assert false, 'unknown visibility refused';
  exception when check_violation then null; end;
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000032';
do $$ begin
  assert (select count(*) from ski.ski_days) = 5, 'members setting shares with non-friends';
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000030';
update ski.sharing set season_visibility = 'private';
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000031';
do $$ begin
  assert (select count(*) from ski.ski_days) = 1, 'private hides days from friends';
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000030';
do $$ begin
  assert (select count(*) from ski.ski_days) = 4, 'private still shows your own and friends'' shared days';
end $$;

-- Outsider: nothing.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000033';
do $$ begin
  assert (select count(*) from ski.ski_days) = 0, 'non-member reads no days';
  assert (select count(*) from ski.sharing) = 0, 'non-member reads no sharing';
end $$;

-- Challenges. Amy starts one; she is a player automatically.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000030';
do $$ declare cid bigint; n int; begin
  insert into ski.challenges (title, metric, starts_on, ends_on)
  values ('Most days in December', 'days', '2026-12-01', '2026-12-31')
  returning id into cid;
  perform set_config('test.cid', cid::text, false);
  assert (select status from ski.challenge_players where challenge_id = cid) = 'accepted', 'creator plays';
  begin
    insert into ski.challenges (title, metric, starts_on, ends_on)
    values ('Bad', 'days_at', '2026-12-01', '2026-12-31');
    assert false, 'days_at needs a mountain';
  exception when check_violation then null; end;
  begin
    insert into ski.challenges (title, metric, starts_on, ends_on)
    values ('Bad', 'days', '2026-12-31', '2026-12-01');
    assert false, 'ends before it starts';
  exception when check_violation then null; end;
  begin
    insert into ski.challenge_players (challenge_id, user_id)
    values (cid, '00000000-0000-0000-0000-000000000032');
    assert false, 'can only invite friends';
  exception when insufficient_privilege then null; end;
  insert into ski.challenge_players (challenge_id, user_id)
  values (cid, '00000000-0000-0000-0000-000000000031');
  begin
    insert into ski.challenge_players (challenge_id, user_id, status)
    values (cid, '00000000-0000-0000-0000-000000000031', 'accepted');
    assert false, 'cannot accept for a friend';
  exception when insufficient_privilege or unique_violation then null; end;
  assert (select count(*) from ski.challenge_standings(cid)) = 1, 'only accepted players score';
  assert (select score from ski.challenge_standings(cid)) = 3, 'Amy has 3 December days, even while private';
end $$;

-- Cat isn't in it: can't see it, its roster or standings, or join herself.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000032';
do $$ begin
  assert (select count(*) from ski.challenges) = 0, 'outsiders do not see the challenge';
  assert (select count(*) from ski.challenge_players) = 0, 'outsiders do not see the roster';
  assert (select count(*) from ski.challenge_standings(current_setting('test.cid')::bigint)) = 0, 'outsiders get no standings';
  begin
    insert into ski.challenge_players (challenge_id, user_id)
    values (current_setting('test.cid')::bigint, '00000000-0000-0000-0000-000000000032');
    assert false, 'cannot join uninvited';
  exception when insufficient_privilege then null; end;
end $$;

-- Ben sees the invite, accepts, and scores.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000031';
do $$ declare n int; cid bigint := current_setting('test.cid')::bigint; begin
  assert (select count(*) from ski.challenges) = 1, 'invitee sees the challenge';
  assert (select count(*) from ski.challenge_standings(cid)) = 1, 'invitee previews standings';
  update ski.challenge_players set status = 'accepted', responded_at = now()
   where challenge_id = cid and user_id = '00000000-0000-0000-0000-000000000031';
  update ski.challenge_players set status = 'declined'
   where challenge_id = cid and user_id = '00000000-0000-0000-0000-000000000030';
  get diagnostics n = row_count;
  assert n = 0, 'cannot answer for someone else';
  update ski.challenges set title = 'Mine now';
  get diagnostics n = row_count;
  assert n = 0, 'only the creator edits';
  assert (select count(*) from ski.challenge_standings(cid)) = 2, 'both play';
  assert (select score from ski.challenge_standings(cid) where user_id = '00000000-0000-0000-0000-000000000031') = 1, 'Ben 1';
  -- Ben leaves.
  delete from ski.challenge_players where challenge_id = cid and user_id = '00000000-0000-0000-0000-000000000031';
  assert (select count(*) from ski.challenges) = 0, 'leaving hides the challenge';
end $$;

-- Mountains and days-at metrics; creators remove players and delete.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000030';
do $$ declare cid bigint; n int; begin
  insert into ski.challenges (title, metric, starts_on, ends_on)
  values ('Most mountains', 'mountains', '2026-12-01', '2027-03-31') returning id into cid;
  assert (select score from ski.challenge_standings(cid)) = 2, 'Amy skied 2 mountains';
  insert into ski.challenges (title, metric, mountain_id, starts_on, ends_on)
  values ('Killington days', 'days_at', current_setting('test.wf_id')::bigint, '2026-12-01', '2027-03-31') returning id into cid;
  assert (select score from ski.challenge_standings(cid)) = 2, 'Amy 2 Killington days';
  insert into ski.challenge_players (challenge_id, user_id) values (cid, '00000000-0000-0000-0000-000000000031');
  delete from ski.challenge_players where challenge_id = cid and user_id = '00000000-0000-0000-0000-000000000030';
  get diagnostics n = row_count;
  assert n = 0, 'creator cannot leave their own challenge';
  delete from ski.challenge_players where challenge_id = cid and user_id = '00000000-0000-0000-0000-000000000031';
  get diagnostics n = row_count;
  assert n = 1, 'creator removes a player';
  delete from ski.challenges where id = cid;
  assert (select count(*) from ski.challenges) = 2, 'creator deletes';
end $$;

-- Unfriending stops sharing and new invites.
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000031';
do $$ begin
  delete from ski.friendships;
  assert (select count(*) from ski.friendships) = 0, 'either side unfriends';
end $$;

set role anon;
do $$ begin
  begin
    perform 1 from ski.friendships;
    assert false, 'anon cannot read friendships';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from ski.challenges;
    assert false, 'anon cannot read challenges';
  exception when insufficient_privilege then null; end;
  begin
    perform ski.challenge_standings(1);
    assert false, 'anon cannot call standings';
  exception when insufficient_privilege then null; end;
end $$;

-- Everything goes with the user.
reset role;
set request.jwt.claim.sub = '';
delete from auth.users where id in (
  '00000000-0000-0000-0000-000000000030', '00000000-0000-0000-0000-000000000031',
  '00000000-0000-0000-0000-000000000032', '00000000-0000-0000-0000-000000000033');
do $$ begin
  assert (select count(*) from ski.challenges) = 0, 'challenges go with the creator';
  assert (select count(*) from ski.sharing) = 0, 'sharing goes with the user';
end $$;
select 'SKI SOCIAL TESTS PASSED';
