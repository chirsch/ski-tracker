-- Ski-day log (T21): members record the days they skied a mountain.
--
-- One row per (user, mountain, day), with an optional 1-5 rating and a short
-- note. A member adds, edits and deletes only their own days, and only while
-- they are a ski member. Ski members can also read each other's days, so
-- friends see where everyone has been. Rows go away with the user or the
-- mountain. Everything is in `ski`; nothing in `public` changes.

create table ski.ski_days (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  mountain_id bigint not null references ski.mountains (id) on delete cascade,
  day         date not null check (day >= date '2000-01-01'),
  rating      smallint check (rating between 1 and 5),
  note        text check (char_length(note) <= 500),
  created_at  timestamptz not null default now(),
  unique (user_id, mountain_id, day)
);

create index ski_days_mountain_day_idx on ski.ski_days (mountain_id, day);
create index ski_days_user_day_idx on ski.ski_days (user_id, day desc);

alter table ski.ski_days enable row level security;

grant select, insert, update, delete on ski.ski_days to authenticated;
grant all on ski.ski_days to service_role;

-- Any ski member reads every member's days (their own included).
create policy "Members read ski days" on ski.ski_days
  for select to authenticated
  using ((select public.has_app_access('ski')));
create policy "Members log own ski days" on ski.ski_days
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Members edit own ski days" on ski.ski_days
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')))
  with check (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Members delete own ski days" on ski.ski_days
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
