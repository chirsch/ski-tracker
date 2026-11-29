-- Followed mountains: each ski member picks the mountains their dashboard shows.
--
-- One row per (user, mountain). A member reads, adds and removes only their
-- own rows, and only while they are a ski member. Rows go away with the user
-- or the mountain. Everything is in `ski`; nothing in `public` changes.

create table ski.follows (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  mountain_id bigint not null references ski.mountains (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, mountain_id)
);

create index follows_mountain_id_idx on ski.follows (mountain_id);

alter table ski.follows enable row level security;

grant select, insert, delete on ski.follows to authenticated;
grant all on ski.follows to service_role;

create policy "Members read own follows" on ski.follows
  for select to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Members follow mountains" on ski.follows
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Members unfollow mountains" on ski.follows
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
