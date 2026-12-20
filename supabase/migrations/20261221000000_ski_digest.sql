-- Morning digest email (T22, issue #46).
--
-- Opt-in: a member with no ski.digest_settings row, or with `enabled` off,
-- gets nothing. A member who turns it on picks the days of the week and the
-- hour (Eastern). Every hour at :20, pg_cron runs ski.run_digest(), which
-- calls the `digest` Edge Function only when someone is due. The function
-- claims the due members (ski.claim_due_digests, which marks them sent for
-- today so an overlapping run can't send twice), builds each email from the
-- latest reports and forecasts, and sends it through Resend. A failed send
-- is released (ski.release_digest) so the next hourly run tries again, up to
-- 3 hours after the chosen time.
--
-- The email's unsubscribe link carries the row's own token, which turns the
-- digest off and nothing else (the snow alert channels are separate).
--
-- Shared-project footprint (outside `ski`): one cron job, `ski-digest`. It
-- reuses pg_net and the Vault secrets from the ingest migration
-- (20261129030000). Nothing in `public` changes.

create table ski.digest_settings (
  user_id           uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  enabled           boolean not null default false,
  -- Days of the week to send, 0 = Sunday ... 6 = Saturday (Postgres `dow`).
  days              smallint[] not null default '{0,6}'
                    check (days <@ '{0,1,2,3,4,5,6}'::smallint[] and cardinality(days) <= 7),
  -- Hour of the day to send, Eastern time.
  send_hour         smallint not null default 7 check (send_hour between 5 and 10),
  -- Which mountains to include. Null means the mountains the member follows.
  mountain_ids      bigint[] check (mountain_ids is null or cardinality(mountain_ids) <= 50),
  -- Skip the email when nothing is open and no snow is on the way.
  skip_quiet        boolean not null default true,
  unsubscribe_token uuid not null default gen_random_uuid() unique,
  -- Eastern date of the last send (or claim); one email per day at most.
  last_sent_on      date,
  updated_at        timestamptz not null default now()
);

alter table ski.digest_settings enable row level security;

revoke all on ski.digest_settings from public, anon, authenticated;
-- Members write their choices only; the token and last_sent_on stay server-side.
grant select on ski.digest_settings to authenticated;
grant insert (user_id, enabled, days, send_hour, mountain_ids, skip_quiet, updated_at)
  on ski.digest_settings to authenticated;
grant update (enabled, days, send_hour, mountain_ids, skip_quiet, updated_at)
  on ski.digest_settings to authenticated;
grant all on ski.digest_settings to service_role;

create policy "Members read own digest settings" on ski.digest_settings
  for select to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Members add own digest settings" on ski.digest_settings
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Members change own digest settings" on ski.digest_settings
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')))
  with check (user_id = (select auth.uid()) and (select public.has_app_access('ski')));

-- ---------------------------------------------------------------- who is due

-- Members whose digest is due at p_now: switched on, still a ski member, with
-- an email address, today (Eastern) is one of their days, it is their hour or
-- up to 2 hours after it, and nothing went out today yet.
create function ski.digests_due(p_now timestamptz default now())
returns table (user_id uuid, local_date date)
language sql
stable
security definer
set search_path = ''
as $$
  select s.user_id, (p_now at time zone 'America/New_York')::date
    from ski.digest_settings s
    join public.app_members am on am.app_id = 'ski' and am.user_id = s.user_id
    join auth.users u on u.id = s.user_id and u.email is not null
   where s.enabled
     and extract(dow from p_now at time zone 'America/New_York')::smallint = any (s.days)
     and extract(hour from p_now at time zone 'America/New_York') between s.send_hour and s.send_hour + 2
     and s.last_sent_on is distinct from (p_now at time zone 'America/New_York')::date
$$;

-- Hands the digest function the members who are due, marking them sent for
-- today first so an overlapping run can't send twice. mountain_ids is the
-- member's own pick, or the mountains they follow.
create function ski.claim_due_digests(p_now timestamptz default now())
returns table (
  user_id           uuid,
  email             text,
  mountain_ids      bigint[],
  skip_quiet        boolean,
  unsubscribe_token uuid,
  local_date        date
)
language sql
security definer
set search_path = ''
as $$
  with due as (
    select d.user_id, d.local_date from ski.digests_due(p_now) d
  ),
  marked as (
    update ski.digest_settings s
       set last_sent_on = due.local_date
      from due
     where s.user_id = due.user_id
    returning s.user_id, s.mountain_ids, s.skip_quiet, s.unsubscribe_token, s.last_sent_on
  )
  select m.user_id, u.email::text,
         coalesce(m.mountain_ids,
                  array(select f.mountain_id from ski.follows f where f.user_id = m.user_id order by f.mountain_id)),
         m.skip_quiet, m.unsubscribe_token, m.last_sent_on
    from marked m
    join auth.users u on u.id = m.user_id
   order by m.user_id
$$;

-- Undoes a claim after a failed send, so the next hourly run tries again.
create function ski.release_digest(p_user uuid, p_date date)
returns void
language sql
security definer
set search_path = ''
as $$
  update ski.digest_settings set last_sent_on = null
   where user_id = p_user and last_sent_on = p_date
$$;

-- One member's settings for a "send me one now" test, whatever the day.
create function ski.digest_for_user(p_user uuid)
returns table (
  user_id           uuid,
  email             text,
  mountain_ids      bigint[],
  skip_quiet        boolean,
  unsubscribe_token uuid,
  local_date        date
)
language sql
security definer
set search_path = ''
as $$
  select u.id, u.email::text,
         coalesce(s.mountain_ids,
                  array(select f.mountain_id from ski.follows f where f.user_id = u.id order by f.mountain_id)),
         coalesce(s.skip_quiet, true), s.unsubscribe_token,
         (now() at time zone 'America/New_York')::date
    from auth.users u
    join public.app_members am on am.app_id = 'ski' and am.user_id = u.id
    left join ski.digest_settings s on s.user_id = u.id
   where u.id = p_user
$$;

-- The email's unsubscribe link. Anyone holding the token (only the recipient)
-- can switch that member's digest off, and nothing else.
create function ski.unsubscribe_digest(p_token uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with off as (
    update ski.digest_settings set enabled = false, updated_at = now()
     where unsubscribe_token = p_token
    returning 1
  )
  select exists (select 1 from off)
$$;

revoke all on function ski.digests_due(timestamptz) from public, anon, authenticated;
revoke all on function ski.claim_due_digests(timestamptz) from public, anon, authenticated;
revoke all on function ski.release_digest(uuid, date) from public, anon, authenticated;
revoke all on function ski.digest_for_user(uuid) from public, anon, authenticated;
revoke all on function ski.unsubscribe_digest(uuid) from public, anon, authenticated;
grant execute on function ski.digests_due(timestamptz) to service_role;
grant execute on function ski.claim_due_digests(timestamptz) to service_role;
grant execute on function ski.release_digest(uuid, date) to service_role;
grant execute on function ski.digest_for_user(uuid) to service_role;
grant execute on function ski.unsubscribe_digest(uuid) to service_role;

-- ---------------------------------------------------------------- cron

-- Calls the `digest` Edge Function with the same secret header as ingest.
create function ski.invoke_digest()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url    text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'ski_project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'ski_ingest_secret';
  if v_url is null or v_secret is null then
    raise exception 'ski.invoke_digest: Vault secrets ski_project_url and ski_ingest_secret must both exist';
  end if;
  return net.http_post(
    url                  := rtrim(v_url, '/') || '/functions/v1/digest',
    body                 := '{}'::jsonb,
    headers              := jsonb_build_object('Content-Type', 'application/json', 'x-ingest-secret', v_secret),
    timeout_milliseconds := 120000
  );
end $$;

-- Wakes the function only when someone is due. Returns how many are due.
create function ski.run_digest()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_due integer;
begin
  select count(*) into v_due from ski.digests_due(now());
  if v_due > 0 then
    perform ski.invoke_digest();
  end if;
  return v_due;
end $$;

revoke all on function ski.invoke_digest() from public, anon, authenticated, service_role;
revoke all on function ski.run_digest() from public, anon, authenticated, service_role;

-- Hourly at :20, after the collector (:05) and the weather fetch (:07) have
-- landed the morning's reports.
select cron.schedule('ski-digest', '20 * * * *', $$select ski.run_digest()$$);
