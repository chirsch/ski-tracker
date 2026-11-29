-- Snow alerts by email and Telegram.
--
-- Every 15 minutes pg_cron runs ski.run_alerts():
--   1. ski.detect_alerts() reads the stored forecasts and resort reports and
--      keeps one ski.alert_events row per storm (or per powder morning) per
--      mountain, then queues ski.alert_deliveries rows for each follower whose
--      settings it passes, once per channel.
--   2. If anything is due, it calls the `notify` Edge Function, which sends the
--      queued deliveries through Resend (email) and the Telegram Bot API.
--
-- Shared-project footprint (outside `ski`): one cron job, `ski-alerts`. It
-- reuses pg_net and the Vault secrets from the ingest migration
-- (20261129030000). Nothing in `public` changes.

-- ---------------------------------------------------------------- settings

-- One row per user. A user with no row gets the defaults below.
create table ski.alert_settings (
  user_id        uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  storm_enabled  boolean not null default true,
  -- Total forecast summit snowfall of a storm starting within 3 days.
  storm_min_in   numeric not null default 6 check (storm_min_in between 1 and 48),
  powder_enabled boolean not null default true,
  -- New snow in the resort's 24-hour report.
  powder_min_in  numeric not null default 4 check (powder_min_in between 1 and 48),
  -- Hold alerts found between 10 PM and 7 AM Eastern until 7 AM.
  quiet_hours    boolean not null default true,
  updated_at     timestamptz not null default now()
);

-- Where a user's alerts go. Email goes to the user's sign-in address (looked
-- up when sending, so `target` is null). Telegram rows are only made by
-- ski.link_telegram(), with the chat id the bot saw.
create table ski.alert_channels (
  id                bigint generated always as identity primary key,
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind              text not null check (kind in ('email', 'telegram')),
  target            text,
  enabled           boolean not null default true,
  unsubscribe_token uuid not null default gen_random_uuid() unique,
  created_at        timestamptz not null default now(),
  unique (user_id, kind),
  check ((kind = 'email') = (target is null))
);

-- One-time codes for linking Telegram: the settings page makes one and sends
-- the user to t.me/<bot>?start=<token>; the bot's webhook redeems it.
create table ski.telegram_link_tokens (
  token      text primary key default replace(gen_random_uuid()::text, '-', ''),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index telegram_link_tokens_user_id_idx on ski.telegram_link_tokens (user_id);

-- ---------------------------------------------------------------- events and deliveries

-- A storm (a run of forecast days with at least 1 in of summit snow, starting
-- within 3 days) or a powder morning (the resort's 24-hour report). A storm row
-- is updated in place as the forecast changes, so it is alerted once and then
-- only if it grows.
create table ski.alert_events (
  id                bigint generated always as identity primary key,
  mountain_id       bigint not null references ski.mountains (id) on delete cascade,
  -- 'storm' and 'powder' come from ski.detect_alerts(). Other alert types may
  -- add their own kinds and queue ski.alert_deliveries themselves; the sender
  -- then uses details.headline / details.lines / details.path as the text.
  kind              text not null check (kind ~ '^[a-z][a-z_]*$'),
  start_date        date not null,
  end_date          date not null check (end_date >= start_date),
  total_in          numeric not null,
  -- storm: [{"date": "2026-12-02", "in": 3.1}, ...]; powder: {"report_updated_at": ..., "lifts_open": ...}
  details           jsonb not null default '{}',
  first_detected_at timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index alert_events_mountain_kind_idx on ski.alert_events (mountain_id, kind, end_date desc);
create unique index alert_events_powder_day_idx on ski.alert_events (mountain_id, start_date) where kind = 'powder';

-- What each user is told, per channel. `total_in` is the event total at the
-- time, so a storm is re-sent only once it has grown by 4 in since.
create table ski.alert_deliveries (
  id          bigint generated always as identity primary key,
  event_id    bigint not null references ski.alert_events (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  channel_id  bigint not null references ski.alert_channels (id) on delete cascade,
  reason      text not null check (reason in ('new', 'upgrade')),
  total_in    numeric not null,
  send_after  timestamptz not null default now(),
  status      text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'skipped')),
  attempts    integer not null default 0,
  claimed_at  timestamptz,
  sent_at     timestamptz,
  error       text,
  created_at  timestamptz not null default now()
);
create index alert_deliveries_due_idx on ski.alert_deliveries (send_after) where status in ('queued', 'sending');
create index alert_deliveries_event_user_idx on ski.alert_deliveries (event_id, user_id);
create index alert_deliveries_user_idx on ski.alert_deliveries (user_id, created_at desc);
create index alert_deliveries_channel_idx on ski.alert_deliveries (channel_id);

-- ---------------------------------------------------------------- RLS and grants

alter table ski.alert_settings       enable row level security;
alter table ski.alert_channels       enable row level security;
alter table ski.telegram_link_tokens enable row level security;
alter table ski.alert_events         enable row level security;
alter table ski.alert_deliveries     enable row level security;

grant select, insert, update on ski.alert_settings to authenticated;
grant select, insert, delete on ski.alert_channels to authenticated;
grant update (enabled) on ski.alert_channels to authenticated;
grant select, insert, delete on ski.telegram_link_tokens to authenticated;
grant select on ski.alert_events to authenticated;
grant select on ski.alert_deliveries to authenticated;
grant all on ski.alert_settings, ski.alert_channels, ski.telegram_link_tokens,
             ski.alert_events, ski.alert_deliveries to service_role;

create policy "Members read own alert settings" on ski.alert_settings
  for select to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Members add own alert settings" on ski.alert_settings
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Members change own alert settings" on ski.alert_settings
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')))
  with check (user_id = (select auth.uid()) and (select public.has_app_access('ski')));

create policy "Members read own channels" on ski.alert_channels
  for select to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
-- Members add only an email channel themselves; Telegram goes through the bot.
create policy "Members add own email channel" on ski.alert_channels
  for insert to authenticated
  with check (user_id = (select auth.uid()) and kind = 'email' and (select public.has_app_access('ski')));
create policy "Members switch own channels" on ski.alert_channels
  for update to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')))
  with check (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Members remove own channels" on ski.alert_channels
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')));

create policy "Members read own link tokens" on ski.telegram_link_tokens
  for select to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Members make own link tokens" on ski.telegram_link_tokens
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Members remove own link tokens" on ski.telegram_link_tokens
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')));

create policy "Ski members read" on ski.alert_events
  for select to authenticated using ((select public.has_app_access('ski')));

create policy "Members read own deliveries" on ski.alert_deliveries
  for select to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')));

-- ---------------------------------------------------------------- detection

-- When an alert found at p_at may go out: right away, or at the next 7 AM
-- Eastern when the user keeps quiet hours and it is between 10 PM and 7 AM.
create function ski.alert_send_after(p_at timestamptz, p_quiet boolean)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select case
    when not p_quiet then p_at
    when extract(hour from p_at at time zone 'America/New_York') >= 22 then
      (((p_at at time zone 'America/New_York')::date + 1) + time '07:00') at time zone 'America/New_York'
    when extract(hour from p_at at time zone 'America/New_York') < 7 then
      ((p_at at time zone 'America/New_York')::date + time '07:00') at time zone 'America/New_York'
    else p_at
  end
$$;

-- Finds storms and powder mornings, updates ski.alert_events, and queues
-- deliveries. Returns how many deliveries it queued. Safe to run as often as
-- you like: an event is only re-sent to a user once it grows by 4 in.
create function ski.detect_alerts(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- A storm day needs this much summit snow; a storm needs this total before
  -- it is tracked at all (users' own thresholds apply on top).
  c_storm_day_in  constant numeric := 1;
  c_storm_min_in  constant numeric := 2;
  c_powder_min_in constant numeric := 1;
  c_upgrade_in    constant numeric := 4;
  m          record;
  d          record;
  v_today    date;
  v_fetched  timestamptz;
  v_start    date;
  v_end      date;
  v_total    numeric;
  v_days     jsonb;
  v_prev     date;
  v_event_id bigint;
  v_snap     record;
  v_queued   integer;
begin
  for m in select id, timezone from ski.mountains where active loop
    v_today := (p_now at time zone m.timezone)::date;

    -- Storm: the newest summit forecast, if it is fresh.
    select max(fetched_at) into v_fetched
      from ski.forecasts
     where mountain_id = m.id and elevation = 'summit'
       and fetched_at > p_now - interval '3 hours' and fetched_at <= p_now;

    if v_fetched is not null then
      v_start := null; v_end := null; v_total := 0; v_days := '[]'; v_prev := null;
      for d in
        select forecast_date, coalesce(snowfall_in, 0) as snow
          from ski.forecasts
         where mountain_id = m.id and elevation = 'summit' and fetched_at = v_fetched
           and forecast_date >= v_today
         order by forecast_date
      loop
        if v_start is null then
          -- The storm has to start within 3 days (today and the next two).
          exit when d.forecast_date > v_today + 2;
          if d.snow >= c_storm_day_in then
            v_start := d.forecast_date;
          end if;
        end if;
        if v_start is not null then
          exit when d.snow < c_storm_day_in or (v_prev is not null and d.forecast_date <> v_prev + 1);
          v_end := d.forecast_date;
          v_prev := d.forecast_date;
          v_total := v_total + d.snow;
          v_days := v_days || jsonb_build_object('date', d.forecast_date, 'in', round(d.snow, 1));
        end if;
      end loop;

      if v_start is not null and v_total >= c_storm_min_in then
        -- The same storm as one already tracked if their days touch or overlap.
        select id into v_event_id
          from ski.alert_events
         where mountain_id = m.id and kind = 'storm'
           and end_date >= v_today - 1
           and daterange(start_date, end_date, '[]') && daterange(v_start - 1, v_end + 1, '[]')
         order by updated_at desc
         limit 1;
        if v_event_id is null then
          insert into ski.alert_events (mountain_id, kind, start_date, end_date, total_in, details, first_detected_at, updated_at)
          values (m.id, 'storm', v_start, v_end, round(v_total, 1), v_days, p_now, p_now);
        else
          update ski.alert_events
             set start_date = v_start, end_date = v_end, total_in = round(v_total, 1),
                 details = v_days, updated_at = p_now
           where id = v_event_id;
        end if;
      end if;
    end if;

    -- Powder: the resort's newest report, if it is from today.
    select s.new_snow_24h_in, s.report_updated_at, s.lifts_open, s.lifts_total, s.trails_open, s.trails_total
      into v_snap
      from ski.condition_snapshots s
     where s.mountain_id = m.id and s.observed_at > p_now - interval '12 hours' and s.observed_at <= p_now
     order by s.observed_at desc
     limit 1;
    if found and v_snap.new_snow_24h_in >= c_powder_min_in
       and (coalesce(v_snap.report_updated_at, p_now) at time zone m.timezone)::date = v_today then
      insert into ski.alert_events as e (mountain_id, kind, start_date, end_date, total_in, details, first_detected_at, updated_at)
      values (m.id, 'powder', v_today, v_today, v_snap.new_snow_24h_in,
              jsonb_build_object('report_updated_at', v_snap.report_updated_at,
                                 'lifts_open', v_snap.lifts_open, 'lifts_total', v_snap.lifts_total,
                                 'trails_open', v_snap.trails_open, 'trails_total', v_snap.trails_total),
              p_now, p_now)
      on conflict (mountain_id, start_date) where kind = 'powder' do update
        set total_in = greatest(e.total_in, excluded.total_in),
            details = excluded.details,
            updated_at = excluded.updated_at;
    end if;
  end loop;

  -- Queue deliveries: live events x followers who are ski members x their
  -- enabled channels, where the user's threshold is met and they haven't been
  -- told (or, for a storm, it has grown by 4 in since they were told).
  with live as (
    select e.*
      from ski.alert_events e
      join ski.mountains mt on mt.id = e.mountain_id and mt.active
     where (e.kind = 'storm' and e.end_date >= (p_now at time zone mt.timezone)::date)
        or (e.kind = 'powder' and e.start_date = (p_now at time zone mt.timezone)::date)
  ),
  candidates as (
    select l.id as event_id, l.kind, l.total_in, f.user_id,
           coalesce(st.quiet_hours, true) as quiet,
           (select max(dl.total_in) from ski.alert_deliveries dl
             where dl.event_id = l.id and dl.user_id = f.user_id) as last_total
      from live l
      join ski.follows f on f.mountain_id = l.mountain_id
      join public.app_members am on am.app_id = 'ski' and am.user_id = f.user_id
      left join ski.alert_settings st on st.user_id = f.user_id
     where case l.kind
             when 'storm'  then coalesce(st.storm_enabled, true)  and l.total_in >= coalesce(st.storm_min_in, 6)
             when 'powder' then coalesce(st.powder_enabled, true) and l.total_in >= coalesce(st.powder_min_in, 4)
           end
  ),
  due as (
    select c.*, case when c.last_total is null then 'new' else 'upgrade' end as reason
      from candidates c
     where c.last_total is null
        or (c.kind = 'storm' and c.total_in >= c.last_total + c_upgrade_in)
  ),
  ins as (
    insert into ski.alert_deliveries (event_id, user_id, channel_id, reason, total_in, send_after)
    select due.event_id, due.user_id, ch.id, due.reason, due.total_in,
           ski.alert_send_after(p_now, due.quiet)
      from due
      join ski.alert_channels ch on ch.user_id = due.user_id and ch.enabled
    returning 1
  )
  select count(*) into v_queued from ins;

  return v_queued;
end $$;

revoke all on function ski.alert_send_after(timestamptz, boolean) from public, anon;
grant execute on function ski.alert_send_after(timestamptz, boolean) to authenticated, service_role;
revoke all on function ski.detect_alerts(timestamptz) from public, anon, authenticated;
grant execute on function ski.detect_alerts(timestamptz) to service_role;

-- ---------------------------------------------------------------- sending (service role)

-- Hands the notify function the deliveries that are due, marking them
-- `sending` so an overlapping run can't send them twice. A delivery stuck in
-- `sending` for 10 minutes (a crashed run) is handed out again. Deliveries more
-- than 12 hours late are skipped rather than sent stale.
create function ski.claim_due_deliveries(p_limit integer default 200)
returns table (
  id            bigint,
  user_id       uuid,
  channel_kind  text,
  target        text,
  unsubscribe_token uuid,
  reason        text,
  total_in      numeric,
  event_kind    text,
  start_date    date,
  end_date      date,
  details       jsonb,
  mountain_slug text,
  mountain_name text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  update ski.alert_deliveries dl
     set status = 'skipped', error = 'more than 12 hours late'
   where dl.status = 'queued' and dl.send_after < now() - interval '12 hours';

  return query
  with picked as (
    select dl.id
      from ski.alert_deliveries dl
     where dl.send_after <= now()
       and (dl.status = 'queued' or (dl.status = 'sending' and dl.claimed_at < now() - interval '10 minutes'))
     order by dl.send_after
     limit p_limit
     for update skip locked
  ),
  marked as (
    update ski.alert_deliveries dl
       set status = 'sending', attempts = dl.attempts + 1, claimed_at = now()
      from picked
     where dl.id = picked.id
    returning dl.*
  )
  select mk.id, mk.user_id, ch.kind,
         case ch.kind when 'email' then u.email::text else ch.target end,
         ch.unsubscribe_token, mk.reason, mk.total_in,
         e.kind, e.start_date, e.end_date, e.details, mt.slug, mt.name
    from marked mk
    join ski.alert_channels ch on ch.id = mk.channel_id
    join ski.alert_events e on e.id = mk.event_id
    join ski.mountains mt on mt.id = e.mountain_id
    join auth.users u on u.id = mk.user_id
   order by mk.user_id, ch.kind, mt.name;
end $$;

-- Records how a claimed batch went: sent, or back in the queue (15 minutes
-- later per attempt) until the third failure.
create function ski.finish_deliveries(p_ids bigint[], p_ok boolean, p_error text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  update ski.alert_deliveries
     set status     = case when p_ok then 'sent' when attempts >= 3 then 'failed' else 'queued' end,
         sent_at    = case when p_ok then now() else sent_at end,
         send_after = case when p_ok then send_after else now() + attempts * interval '15 minutes' end,
         error      = case when p_ok then null else left(p_error, 500) end
   where id = any (p_ids) and status = 'sending'
$$;

-- Redeems a Telegram link code from the bot's /start message. Codes last an hour.
create function ski.link_telegram(p_token text, p_chat_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_at   timestamptz;
begin
  delete from ski.telegram_link_tokens where token = p_token returning user_id, created_at into v_user, v_at;
  if v_user is null then return 'unknown'; end if;
  if v_at < now() - interval '1 hour' then return 'expired'; end if;
  if not exists (select 1 from public.app_members where app_id = 'ski' and user_id = v_user) then
    return 'unknown';
  end if;
  insert into ski.alert_channels (user_id, kind, target, enabled)
  values (v_user, 'telegram', p_chat_id, true)
  on conflict (user_id, kind) do update set target = excluded.target, enabled = true;
  delete from ski.telegram_link_tokens where user_id = v_user;
  return 'linked';
end $$;

revoke all on function ski.claim_due_deliveries(integer) from public, anon, authenticated;
revoke all on function ski.finish_deliveries(bigint[], boolean, text) from public, anon, authenticated;
revoke all on function ski.link_telegram(text, text) from public, anon, authenticated;
grant execute on function ski.claim_due_deliveries(integer) to service_role;
grant execute on function ski.finish_deliveries(bigint[], boolean, text) to service_role;
grant execute on function ski.link_telegram(text, text) to service_role;

-- The unsubscribe link in every email. Anyone holding the token (only the
-- recipient) can switch that one channel off, and nothing else. The link opens
-- a page on the site, which calls the notify function; anon has no access to
-- `ski` at all, so only the service role runs this.
create function ski.unsubscribe_alerts(p_token uuid)
returns text
language sql
security definer
set search_path = ''
as $$
  update ski.alert_channels set enabled = false where unsubscribe_token = p_token returning kind
$$;

revoke all on function ski.unsubscribe_alerts(uuid) from public, anon, authenticated;
grant execute on function ski.unsubscribe_alerts(uuid) to service_role;

-- ---------------------------------------------------------------- cron

-- Calls the `notify` Edge Function with the same secret header as ingest.
create function ski.invoke_notify(p_body jsonb default '{}'::jsonb)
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
    raise exception 'ski.invoke_notify: Vault secrets ski_project_url and ski_ingest_secret must both exist';
  end if;
  return net.http_post(
    url                  := rtrim(v_url, '/') || '/functions/v1/notify',
    body                 := p_body,
    headers              := jsonb_build_object('Content-Type', 'application/json', 'x-ingest-secret', v_secret),
    timeout_milliseconds := 60000
  );
end $$;

-- Detects, then wakes the sender only when something is due.
create function ski.run_alerts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_queued integer;
begin
  v_queued := ski.detect_alerts();
  if exists (select 1 from ski.alert_deliveries
              where status in ('queued', 'sending') and send_after <= now()) then
    perform ski.invoke_notify();
  end if;
  return v_queued;
end $$;

revoke all on function ski.invoke_notify(jsonb) from public, anon, authenticated, service_role;
revoke all on function ski.run_alerts() from public, anon, authenticated, service_role;

-- Every 15 minutes, starting at :12 so it follows the hourly weather fetch (:07).
select cron.schedule('ski-alerts', '12,27,42,57 * * * *', $$select ski.run_alerts()$$);
