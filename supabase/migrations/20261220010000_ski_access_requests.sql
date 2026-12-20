-- Access requests: sign-ups become "request access".
--
-- Anyone with a login (a new sign-up, or a Mixtionary user) who isn't a ski
-- member can ask to be let in. They leave a name and an optional note; ski
-- admins see the pending requests on the admin page and approve or decline
-- each one. Approving adds a `member` row to public.app_members for app 'ski'
-- (the same row an admin could add by hand under the existing "Admins add
-- members" policy), so the requester gets in on their next page load.
--
-- Shared-project footprint: everything new is in `ski`. The only thing that
-- touches `public` is data: ski.decide_access_request() inserts app_members
-- rows with app_id = 'ski', and nothing else.

create table ski.access_requests (
  user_id     uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- Copied from auth.users when the request is made, so admins can see who it is.
  email       text not null,
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  note        text check (note is null or char_length(note) <= 500),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  decided_by  uuid references auth.users (id) on delete set null
);
create index access_requests_pending_idx on ski.access_requests (created_at) where status = 'pending';
create index access_requests_decided_by_idx on ski.access_requests (decided_by);

alter table ski.access_requests enable row level security;

-- Reads only. Writes go through the functions below.
grant select on ski.access_requests to authenticated;
grant all on ski.access_requests to service_role;

create policy "Requesters see their own; admins see all" on ski.access_requests
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.has_app_access('ski', 'admin')));

-- Makes or updates the caller's request. A pending request can be edited;
-- once approved or declined it stays as it is. Ski members have nothing to
-- request.
create function ski.request_access(p_name text, p_note text default null)
returns ski.access_requests
language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_name  text := btrim(coalesce(p_name, ''));
  v_note  text := nullif(btrim(coalesce(p_note, '')), '');
  v_row   ski.access_requests;
begin
  if v_uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if public.has_app_access('ski') then
    raise exception 'Already a Ski Tracker member' using errcode = '23505';
  end if;
  if char_length(v_name) not between 1 and 80 then
    raise exception 'Enter your name (up to 80 characters)' using errcode = '22023';
  end if;
  if v_note is not null and char_length(v_note) > 500 then
    raise exception 'Keep the note under 500 characters' using errcode = '22023';
  end if;

  insert into ski.access_requests (user_id, email, name, note)
  select v_uid, coalesce(u.email::text, ''), v_name, v_note
    from auth.users u where u.id = v_uid
  on conflict (user_id) do update
    set name = excluded.name, note = excluded.note, email = excluded.email
    where ski.access_requests.status = 'pending';

  select * into v_row from ski.access_requests where user_id = v_uid;
  return v_row;
end;
$$;

-- Approves or declines a pending request. Approving makes the requester a
-- ski member. Returns false when there was no pending request.
create function ski.decide_access_request(p_user_id uuid, p_approve boolean)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_found boolean;
begin
  if not public.has_app_access('ski', 'admin') then
    raise exception 'Ski admins only' using errcode = '42501';
  end if;

  update ski.access_requests
     set status = case when p_approve then 'approved' else 'declined' end,
         decided_at = now(),
         decided_by = auth.uid()
   where user_id = p_user_id and status = 'pending';
  v_found := found;

  if v_found and p_approve then
    insert into public.app_members (app_id, user_id, role)
    values ('ski', p_user_id, 'member')
    on conflict (app_id, user_id) do nothing;
  end if;
  return v_found;
end;
$$;

-- Pending requests for the admin page, leaving out anyone who has become a
-- member some other way (an invite, say).
create function ski.list_access_requests()
returns table (user_id uuid, email text, name text, note text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_app_access('ski', 'admin') then
    raise exception 'Ski admins only' using errcode = '42501';
  end if;
  return query
    select r.user_id, r.email, r.name, r.note, r.created_at
      from ski.access_requests r
     where r.status = 'pending'
       and not exists (select 1 from public.app_members m
                        where m.app_id = 'ski' and m.user_id = r.user_id)
     order by r.created_at;
end;
$$;

revoke all on function ski.request_access(text, text) from public, anon;
revoke all on function ski.decide_access_request(uuid, boolean) from public, anon;
revoke all on function ski.list_access_requests() from public, anon;
grant execute on function ski.request_access(text, text) to authenticated;
grant execute on function ski.decide_access_request(uuid, boolean) to authenticated;
grant execute on function ski.list_access_requests() to authenticated;
