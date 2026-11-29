-- Shared multi-app access for the Supabase project that Mixtionary already uses.
--
-- Conventions:
--   * The `public` schema belongs to Mixtionary (legacy). Every other app gets
--     its own schema (Ski Tracker uses `ski`).
--   * Every login is shared across apps. Access to an app comes from a row in
--     public.app_members, never from just having signed up.
--   * A signup is tagged with an app through raw_user_meta_data.app. Signups
--     without a tag count as Mixtionary, so Mixtionary's client needs no change.

-- ---------------------------------------------------------------- tables

create table public.apps (
  id         text primary key check (id ~ '^[a-z][a-z0-9_]*$'),
  name       text not null,
  created_at timestamptz not null default now()
);

create table public.app_members (
  app_id     text not null references public.apps (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       text not null default 'member' check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (app_id, user_id)
);
create index app_members_user_id_idx on public.app_members (user_id);

create table public.app_invites (
  id          uuid primary key default gen_random_uuid(),
  app_id      text not null references public.apps (id) on delete cascade,
  email       text not null check (email = lower(email)),
  role        text not null default 'member' check (role in ('owner', 'admin', 'member')),
  invited_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id) on delete set null
);
create unique index app_invites_pending_uniq on public.app_invites (app_id, email) where accepted_at is null;

-- Invites are matched case-insensitively: emails are stored lowercased.
create function public.app_invites_lower_email()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.email := lower(trim(new.email));
  return new;
end;
$$;
create trigger app_invites_lower_email before insert or update of email on public.app_invites
  for each row execute function public.app_invites_lower_email();
create index app_invites_invited_by_idx on public.app_invites (invited_by);
create index app_invites_accepted_by_idx on public.app_invites (accepted_by);

-- ---------------------------------------------------------------- helpers

create function public.app_role_rank(p_role text)
returns int language sql immutable set search_path = '' as $$
  select case p_role when 'owner' then 3 when 'admin' then 2 when 'member' then 1 else 0 end
$$;

create function public.has_app_access(p_app text, p_min_role text default 'member')
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.app_members m
     where m.app_id = p_app
       and m.user_id = (select auth.uid())
       and public.app_role_rank(m.role) >= public.app_role_rank(p_min_role)
  )
$$;

-- Turns pending invites for the caller's confirmed email into memberships.
-- Apps call this right after sign-in. Returns the app ids that were joined.
create function public.claim_invites()
returns setof text language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
begin
  if v_uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  select u.email into v_email
    from auth.users u
   where u.id = v_uid and u.email_confirmed_at is not null;
  if v_email is null then
    return;
  end if;

  return query
  with claimed as (
    update public.app_invites i
       set accepted_at = now(), accepted_by = v_uid
     where i.accepted_at is null
       and i.email = lower(v_email)
    returning i.app_id, i.role
  )
  insert into public.app_members as m (app_id, user_id, role)
  select c.app_id, v_uid, c.role from claimed c
  on conflict (app_id, user_id) do update
     set role = case when public.app_role_rank(excluded.role) > public.app_role_rank(m.role)
                     then excluded.role else m.role end
  returning m.app_id;
end;
$$;

revoke all on function public.app_role_rank(text) from public, anon;
revoke all on function public.has_app_access(text, text) from public, anon;
revoke all on function public.claim_invites() from public, anon;
grant execute on function public.app_role_rank(text) to authenticated;
grant execute on function public.has_app_access(text, text) to authenticated;
grant execute on function public.claim_invites() to authenticated;

-- ---------------------------------------------------------------- RLS

alter table public.apps enable row level security;
alter table public.app_members enable row level security;
alter table public.app_invites enable row level security;

revoke all on public.apps, public.app_members, public.app_invites from anon;
grant select on public.apps to authenticated;
grant select, insert, update, delete on public.app_members, public.app_invites to authenticated;

create policy "Signed-in users can list apps" on public.apps
  for select to authenticated using (true);

create policy "Members see own memberships; admins see their app" on public.app_members
  for select to authenticated
  using (user_id = (select auth.uid()) or public.has_app_access(app_id, 'admin'));

-- Admins manage members of their app. Only owners can grant or change the owner role.
create policy "Admins add members" on public.app_members
  for insert to authenticated
  with check (public.has_app_access(app_id, 'admin')
              and (role <> 'owner' or public.has_app_access(app_id, 'owner')));
create policy "Admins change members" on public.app_members
  for update to authenticated
  using (public.has_app_access(app_id, 'admin')
         and (role <> 'owner' or public.has_app_access(app_id, 'owner')))
  with check (public.has_app_access(app_id, 'admin')
              and (role <> 'owner' or public.has_app_access(app_id, 'owner')));
create policy "Admins remove members; anyone can leave" on public.app_members
  for delete to authenticated
  using (user_id = (select auth.uid())
         or (public.has_app_access(app_id, 'admin')
             and (role <> 'owner' or public.has_app_access(app_id, 'owner'))));

create policy "Admins see invites" on public.app_invites
  for select to authenticated using (public.has_app_access(app_id, 'admin'));
create policy "Admins create invites" on public.app_invites
  for insert to authenticated
  with check (public.has_app_access(app_id, 'admin')
              and (role <> 'owner' or public.has_app_access(app_id, 'owner')));
create policy "Admins edit invites" on public.app_invites
  for update to authenticated
  using (public.has_app_access(app_id, 'admin'))
  with check (public.has_app_access(app_id, 'admin')
              and (role <> 'owner' or public.has_app_access(app_id, 'owner')));
create policy "Admins delete invites" on public.app_invites
  for delete to authenticated using (public.has_app_access(app_id, 'admin'));

-- ---------------------------------------------------------------- seed + backfill

insert into public.apps (id, name) values
  ('mixtionary', 'Mixtionary'),
  ('ski', 'Ski Tracker');

-- Everyone who has a Mixtionary profile today is a Mixtionary member.
insert into public.app_members (app_id, user_id)
select 'mixtionary', p.id from public.profiles p
on conflict do nothing;

-- ---------------------------------------------------------------- Mixtionary: app-aware signup

-- Only Mixtionary signups (untagged, or app = 'mixtionary') get a profile.
-- Profiles are publicly readable, so other apps' users must not get one.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if coalesce(new.raw_user_meta_data ->> 'app', 'mixtionary') = 'mixtionary' then
    insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
    insert into public.app_members (app_id, user_id) values ('mixtionary', new.id)
      on conflict do nothing;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- Mixtionary: app-aware account deletion

-- Same behavior as before when the user only uses Mixtionary: the whole login
-- is deleted. If they also belong to another app, only Mixtionary's data is
-- removed. Each public-schema foreign key to auth.users has its ON DELETE rule
-- applied by hand, so the result matches a real delete and keeps working as
-- Mixtionary adds tables.
create or replace function public.delete_account()
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  v_uid uuid := auth.uid();
  r     record;
begin
  if v_uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  -- Recipes nobody else was meant to see go with the account. Their lines,
  -- photos, ratings, saves, trials and makes cascade from drinks.
  delete from public.drinks
   where created_by = v_uid
     and visibility is distinct from 'public';

  -- Search history stays as anonymous counts for Trending, not as a person's.
  update public.search_logs set user_id = null where user_id = v_uid;

  if not exists (
    select 1 from public.app_members
     where user_id = v_uid and app_id <> 'mixtionary'
  ) then
    -- Mixtionary-only user: delete the login. Everything keyed to the user
    -- cascades from here, as before.
    delete from auth.users where id = v_uid;
    return;
  end if;

  -- Shared login: apply the ON DELETE rules for public-schema tables only.
  -- SET NULL / SET DEFAULT first, CASCADE deletes last.
  for r in
    select c.conrelid::regclass as tbl, a.attname as col, c.confdeltype as act
      from pg_constraint c
      join pg_class t      on t.oid = c.conrelid
      join pg_namespace n  on n.oid = t.relnamespace
      join pg_attribute a  on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f'
       and c.confrelid = 'auth.users'::regclass
       and n.nspname = 'public'
       and t.relname not in ('app_members', 'app_invites')
       and array_length(c.conkey, 1) = 1
     order by (c.confdeltype = 'c'), t.relname
  loop
    if r.act = 'c' then
      execute format('delete from %s where %I = $1', r.tbl, r.col) using v_uid;
    elsif r.act = 'n' then
      execute format('update %s set %I = null where %I = $1', r.tbl, r.col, r.col) using v_uid;
    elsif r.act = 'd' then
      execute format('update %s set %I = default where %I = $1', r.tbl, r.col, r.col) using v_uid;
    end if;
  end loop;

  delete from public.app_members where user_id = v_uid and app_id = 'mixtionary';
end;
$$;
