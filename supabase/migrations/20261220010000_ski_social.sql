-- Friends, season sharing and challenges.
--
-- Friends: a member sends a request to another ski member (found by display
-- name in ski.profiles); the other member accepts or declines. Either side
-- can cancel or unfriend by deleting the row.
--
-- Sharing: each member picks who can read their ski days (and so their
-- season stats): just them, their friends (the default), or every ski member.
-- This replaces the old "every member reads every day" policy on ski.ski_days.
--
-- Challenges: a member starts a challenge over a date range (most days, most
-- mountains, or most days at one mountain) and invites friends. Players who
-- accept see the standings, which ski.challenge_standings() counts from the
-- players' ski days whatever their sharing setting: joining a challenge
-- shares only your score in it.
--
-- Everything is in `ski`; nothing in `public` changes.

-- ---------------------------------------------------------------------------
-- Helpers

-- Whether a user is a ski member. public.app_members only shows a member
-- their own row, so the friend-request check needs this definer function.
create function ski.is_member(p_user uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_members
    where app_id = 'ski' and user_id = p_user
  )
$$;

-- ---------------------------------------------------------------------------
-- Friendships

create table ski.friendships (
  requester    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  addressee    uuid not null references auth.users (id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  primary key (requester, addressee),
  check (requester <> addressee)
);

-- One row per pair, whichever side asked.
create unique index friendships_pair_uniq
  on ski.friendships (least(requester, addressee), greatest(requester, addressee));
create index friendships_addressee_idx on ski.friendships (addressee);

alter table ski.friendships enable row level security;

grant select, insert, delete on ski.friendships to authenticated;
grant update (status, responded_at) on ski.friendships to authenticated;
grant all on ski.friendships to service_role;

create policy "Members read own friendships" on ski.friendships
  for select to authenticated
  using (
    (select auth.uid()) in (requester, addressee)
    and (select public.has_app_access('ski'))
  );
create policy "Members ask other members" on ski.friendships
  for insert to authenticated
  with check (
    requester = (select auth.uid())
    and status = 'pending'
    and responded_at is null
    and (select public.has_app_access('ski'))
    and ski.is_member(addressee)
  );
create policy "Members accept requests to them" on ski.friendships
  for update to authenticated
  using (
    addressee = (select auth.uid())
    and status = 'pending'
    and (select public.has_app_access('ski'))
  )
  with check (addressee = (select auth.uid()) and status = 'accepted');
create policy "Either side cancels, declines or unfriends" on ski.friendships
  for delete to authenticated
  using ((select auth.uid()) in (requester, addressee));

-- Whether the caller and p_other are friends (accepted).
create function ski.is_friend(p_other uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from ski.friendships
    where status = 'accepted'
      and ((requester = auth.uid() and addressee = p_other)
        or (addressee = auth.uid() and requester = p_other))
  )
$$;

-- ---------------------------------------------------------------------------
-- Sharing

create table ski.sharing (
  user_id           uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  season_visibility text not null default 'friends'
                    check (season_visibility in ('private', 'friends', 'members')),
  updated_at        timestamptz not null default now()
);

alter table ski.sharing enable row level security;

grant select, insert, update, delete on ski.sharing to authenticated;
grant all on ski.sharing to service_role;

-- Members read everyone's setting (so a profile can say "shared with
-- members"); each writes only their own.
create policy "Members read sharing" on ski.sharing
  for select to authenticated
  using ((select public.has_app_access('ski')));
create policy "Members add own sharing" on ski.sharing
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Members edit own sharing" on ski.sharing
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')))
  with check (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Members delete own sharing" on ski.sharing
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- Whether the caller may read p_owner's ski days. No row means 'friends'.
create function ski.can_see_days(p_owner uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_owner = auth.uid()
    or case coalesce(
         (select season_visibility from ski.sharing where user_id = p_owner),
         'friends')
       when 'members' then true
       when 'friends' then ski.is_friend(p_owner)
       else false
     end
$$;

drop policy "Members read ski days" on ski.ski_days;
create policy "Members read shared ski days" on ski.ski_days
  for select to authenticated
  using ((select public.has_app_access('ski')) and ski.can_see_days(user_id));

-- ---------------------------------------------------------------------------
-- Challenges

create table ski.challenges (
  id          bigint generated always as identity primary key,
  created_by  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null check (char_length(btrim(title)) between 1 and 80),
  metric      text not null check (metric in ('days', 'mountains', 'days_at')),
  mountain_id bigint references ski.mountains (id) on delete cascade,
  starts_on   date not null,
  ends_on     date not null,
  created_at  timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on <= starts_on + 366),
  check ((metric = 'days_at') = (mountain_id is not null))
);
create index challenges_created_by_idx on ski.challenges (created_by);
create index challenges_mountain_idx on ski.challenges (mountain_id);

create table ski.challenge_players (
  challenge_id bigint not null references ski.challenges (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  status       text not null default 'invited' check (status in ('invited', 'accepted', 'declined')),
  invited_at   timestamptz not null default now(),
  responded_at timestamptz,
  primary key (challenge_id, user_id)
);
create index challenge_players_user_idx on ski.challenge_players (user_id);

-- Definer helpers so the two tables' policies don't recurse into each other.
create function ski.in_challenge(p_challenge bigint)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from ski.challenge_players
    where challenge_id = p_challenge and user_id = auth.uid()
  )
$$;

create function ski.owns_challenge(p_challenge bigint)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from ski.challenges
    where id = p_challenge and created_by = auth.uid()
  )
$$;

-- The creator plays in their own challenge.
create function ski.challenge_add_creator()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into ski.challenge_players (challenge_id, user_id, status, responded_at)
  values (new.id, new.created_by, 'accepted', now());
  return new;
end
$$;
create trigger challenge_add_creator after insert on ski.challenges
  for each row execute function ski.challenge_add_creator();

alter table ski.challenges enable row level security;
alter table ski.challenge_players enable row level security;

grant select, insert, delete on ski.challenges to authenticated;
grant update (title, ends_on) on ski.challenges to authenticated;
grant all on ski.challenges to service_role;
grant select, insert, delete on ski.challenge_players to authenticated;
grant update (status, responded_at) on ski.challenge_players to authenticated;
grant all on ski.challenge_players to service_role;

create policy "Players read their challenges" on ski.challenges
  for select to authenticated
  using (
    (select public.has_app_access('ski'))
    and (created_by = (select auth.uid()) or ski.in_challenge(id))
  );
create policy "Members start challenges" on ski.challenges
  for insert to authenticated
  with check (created_by = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Creators edit challenges" on ski.challenges
  for update to authenticated
  using (created_by = (select auth.uid()) and (select public.has_app_access('ski')))
  with check (created_by = (select auth.uid()));
create policy "Creators delete challenges" on ski.challenges
  for delete to authenticated
  using (created_by = (select auth.uid()));

create policy "Players read the roster" on ski.challenge_players
  for select to authenticated
  using ((select public.has_app_access('ski')) and ski.in_challenge(challenge_id));
create policy "Creators invite friends" on ski.challenge_players
  for insert to authenticated
  with check (
    (select public.has_app_access('ski'))
    and ski.owns_challenge(challenge_id)
    and status = 'invited'
    and responded_at is null
    and ski.is_friend(user_id)
  );
create policy "Players answer their invite" on ski.challenge_players
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')))
  with check (user_id = (select auth.uid()) and status in ('accepted', 'declined'));
create policy "Players leave; creators remove" on ski.challenge_players
  for delete to authenticated
  using (
    (user_id = (select auth.uid()) and not ski.owns_challenge(challenge_id))
    or (user_id <> (select auth.uid()) and ski.owns_challenge(challenge_id))
  );

-- Scores for one challenge: every accepted player, from their ski days in
-- the challenge's dates. Any player (invited too) may read them.
create function ski.challenge_standings(p_challenge bigint)
returns table (user_id uuid, score integer, last_day date)
language sql stable security definer
set search_path = ''
as $$
  select p.user_id,
         (case c.metric
            when 'mountains' then count(distinct d.mountain_id)
            else count(distinct d.day)
          end)::integer as score,
         max(d.day) as last_day
  from ski.challenges c
  join ski.challenge_players p on p.challenge_id = c.id and p.status = 'accepted'
  left join ski.ski_days d
    on d.user_id = p.user_id
   and d.day between c.starts_on and c.ends_on
   and (c.mountain_id is null or d.mountain_id = c.mountain_id)
  where c.id = p_challenge
    and public.has_app_access('ski')
    and ski.in_challenge(p_challenge)
  group by p.user_id, c.metric
$$;

revoke all on function ski.is_member(uuid) from public, anon;
revoke all on function ski.is_friend(uuid) from public, anon;
revoke all on function ski.can_see_days(uuid) from public, anon;
revoke all on function ski.in_challenge(bigint) from public, anon;
revoke all on function ski.owns_challenge(bigint) from public, anon;
revoke all on function ski.challenge_add_creator() from public, anon, authenticated;
revoke all on function ski.challenge_standings(bigint) from public, anon;
grant execute on function ski.is_member(uuid) to authenticated;
grant execute on function ski.is_friend(uuid) to authenticated;
grant execute on function ski.can_see_days(uuid) to authenticated;
grant execute on function ski.in_challenge(bigint) to authenticated;
grant execute on function ski.owns_challenge(bigint) to authenticated;
grant execute on function ski.challenge_standings(bigint) to authenticated;
