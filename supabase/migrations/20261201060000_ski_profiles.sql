-- Display names for the season page's friends comparison.
--
-- Ski members can read each other's ski days, but nothing a member can read
-- says who a user id is (emails sit in auth.users, and ski.list_members() is
-- for admins). Each member may set a short display name here; members without
-- one show as "Friend". Ski members read every name; each member writes only
-- their own, and only while they are a ski member. Everything is in `ski`;
-- nothing in `public` changes.

create table ski.profiles (
  user_id      uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  updated_at   timestamptz not null default now()
);

alter table ski.profiles enable row level security;

grant select, insert, update, delete on ski.profiles to authenticated;
grant all on ski.profiles to service_role;

create policy "Members read profiles" on ski.profiles
  for select to authenticated
  using ((select public.has_app_access('ski')));
create policy "Members add own profile" on ski.profiles
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Members edit own profile" on ski.profiles
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')))
  with check (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Members delete own profile" on ski.profiles
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
