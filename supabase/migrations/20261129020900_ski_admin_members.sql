-- Admin page (T9): list Ski Tracker members with their emails.
--
-- public.app_members holds only user ids, and auth.users isn't readable by
-- the `authenticated` role, so the admin page can't show who a member is.
-- This function returns the ski members with their emails to ski admins and
-- to nobody else. It lives in `ski`, so nothing in `public` (Mixtionary's
-- schema) changes, and it only ever reads app_id = 'ski'.

create function ski.list_members()
returns table (user_id uuid, email text, role text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_app_access('ski', 'admin') then
    raise exception 'Ski admins only' using errcode = '42501';
  end if;
  return query
    select m.user_id, u.email::text, m.role, m.created_at
      from public.app_members m
      join auth.users u on u.id = m.user_id
     where m.app_id = 'ski'
     order by public.app_role_rank(m.role) desc, u.email;
end;
$$;

revoke all on function ski.list_members() from public, anon;
grant execute on function ski.list_members() to authenticated;
