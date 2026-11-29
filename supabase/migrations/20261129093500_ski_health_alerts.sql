-- Scraper health checks and admin alerts (T14, issue #35).
--
-- Resort conditions come from a collector on Chris's PC, which only runs while
-- he's logged in. Every 15 minutes pg_cron runs ski.run_health_check(), which
-- looks at ski.scrape_runs and ski.condition_snapshots for each active
-- mountain and keeps one ski.health_incidents row per open problem:
--
--   no_recent_run    no successful run (status ok or unchanged) for 6
--                    operating hours (7 AM to 9 PM in the mountain's time
--                    zone), so a PC that is off overnight doesn't count.
--   repeated_errors  the last 3 runs all ended in `error`.
--   blank_fields     the newest snapshot has no lifts_open or trails_open
--                    although the one before it had them (the parser likely
--                    broke on a page change).
--
-- When an incident opens, and again when it clears, ski admins get one
-- message through the snow-alert sender (20261129080000_ski_alerts.sql):
-- a ski.alert_events row (kind health_problem / health_recovered) with the
-- text in details, plus ski.alert_deliveries rows. Nothing is sent while an
-- incident simply stays open. Admins can turn these off with
-- ski.alert_settings.health_enabled.
--
-- Shared-project footprint (outside `ski`): one cron job, `ski-health`.
-- Nothing in `public` changes.

-- ---------------------------------------------------------------- tables

-- Health alerts go to admins by email even if they haven't turned on snow
-- alerts; this is how an admin opts out.
alter table ski.alert_settings
  add column health_enabled boolean not null default true;

create table ski.health_incidents (
  id                bigint generated always as identity primary key,
  mountain_id       bigint not null references ski.mountains (id) on delete cascade,
  kind              text not null check (kind in ('no_recent_run', 'repeated_errors', 'blank_fields')),
  opened_at         timestamptz not null default now(),
  resolved_at       timestamptz check (resolved_at >= opened_at),
  -- no_recent_run: {"last_success_at": ...}; repeated_errors: {"runs": 3,
  -- "error": "...", "http_status": 403}; blank_fields: {"fields": ["lifts_open"]}
  details           jsonb not null default '{}',
  opened_event_id   bigint references ski.alert_events (id) on delete set null,
  resolved_event_id bigint references ski.alert_events (id) on delete set null
);
-- At most one open incident of each kind per mountain: this is the dedupe.
create unique index health_incidents_open_idx on ski.health_incidents (mountain_id, kind)
  where resolved_at is null;
create index health_incidents_mountain_opened_idx on ski.health_incidents (mountain_id, opened_at desc);
create index health_incidents_opened_event_idx on ski.health_incidents (opened_event_id);
create index health_incidents_resolved_event_idx on ski.health_incidents (resolved_event_id);

alter table ski.health_incidents enable row level security;
grant select on ski.health_incidents to authenticated;
grant all on ski.health_incidents to service_role;
create policy "Ski members read" on ski.health_incidents
  for select to authenticated using ((select public.has_app_access('ski')));

-- ---------------------------------------------------------------- freshness

-- Hours between p_from and p_to that fall between p_open and p_close local
-- time in p_tz. lib/dashboard/freshness.ts mirrors this for the badge.
create function ski.operating_hours_between(
  p_from  timestamptz,
  p_to    timestamptz,
  p_tz    text,
  p_open  time default '07:00',
  p_close time default '21:00'
)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(greatest(0::numeric, extract(epoch from
           least(p_to, (g.day::date + p_close) at time zone p_tz)
           - greatest(p_from, (g.day::date + p_open) at time zone p_tz)))), 0) / 3600
    from generate_series((p_from at time zone p_tz)::date,
                         (p_to at time zone p_tz)::date,
                         interval '1 day') as g(day)
   where p_to > p_from
$$;

revoke all on function ski.operating_hours_between(timestamptz, timestamptz, text, time, time) from public, anon;
grant execute on function ski.operating_hours_between(timestamptz, timestamptz, text, time, time) to authenticated, service_role;

-- One row per active mountain: when conditions were last fetched
-- successfully, and its open incidents. The dashboard's freshness badge reads it.
create view ski.mountain_health with (security_invoker = true) as
select
  m.id as mountain_id,
  m.slug,
  (select max(sr.started_at) from ski.scrape_runs sr
    where sr.mountain_id = m.id and sr.status in ('ok', 'unchanged')) as last_success_at,
  (select coalesce(jsonb_agg(jsonb_build_object('kind', i.kind, 'opened_at', i.opened_at)
                             order by i.opened_at), '[]'::jsonb)
     from ski.health_incidents i
    where i.mountain_id = m.id and i.resolved_at is null) as open_incidents
from ski.mountains m
where m.active;

grant select on ski.mountain_health to authenticated, service_role;

-- ---------------------------------------------------------------- incidents

-- "Sun Nov 29, 9:05 AM" in the mountain's time zone.
create function ski.health_time(p_at timestamptz, p_tz text)
returns text
language sql
stable
set search_path = ''
as $$
  select to_char(p_at at time zone p_tz, 'Dy Mon FMDD, FMHH12:MI AM')
$$;

-- "40 minutes", "3 hours", "2 days".
create function ski.health_duration(p_from timestamptz, p_to timestamptz)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when s < 5400 then greatest(1, round(s / 60)) || ' minutes'
    when s < 172800 then round(s / 3600) || ' hours'
    else round(s / 86400) || ' days'
  end
  from (select extract(epoch from p_to - p_from) as s) x
$$;

-- Opens or clears one kind of incident for one mountain, and queues the admin
-- messages. Returns how many deliveries it queued. Called by
-- ski.check_health(); does nothing while the state is unchanged.
create function ski.sync_health_incident(
  p_mountain_id bigint,
  p_kind        text,
  p_active      boolean,
  p_details     jsonb,
  p_now         timestamptz
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  m        record;
  v_inc    ski.health_incidents;
  v_today  date;
  v_head   text;
  v_lines  text[];
  v_event  bigint;
  v_queued integer;
begin
  select id, slug, name, timezone into m from ski.mountains where id = p_mountain_id;
  select * into v_inc from ski.health_incidents
   where mountain_id = p_mountain_id and kind = p_kind and resolved_at is null;
  v_today := (p_now at time zone m.timezone)::date;

  if p_active and v_inc.id is null then
    case p_kind
      when 'no_recent_run' then
        v_head := m.name || ': no conditions update since '
                  || ski.health_time((p_details ->> 'last_success_at')::timestamptz, m.timezone);
        v_lines := array['No successful check for ' || (p_details ->> 'operating_hours')
                         || ' hours during the day. Is the collector running?'];
      when 'repeated_errors' then
        v_head := m.name || ': the last ' || (p_details ->> 'runs') || ' conditions checks failed';
        v_lines := array['Latest error: ' || coalesce(nullif(p_details ->> 'error', ''),
                                                      'HTTP ' || (p_details ->> 'http_status'),
                                                      'unknown')];
      else
        v_head := m.name || ': the report came back without '
                  || array_to_string(array(select replace(jsonb_array_elements_text(p_details -> 'fields'), '_', ' ')), ' and ');
        v_lines := array['The report before had them. The resort may have changed its page, so the parser may need a fix.'];
    end case;

    insert into ski.alert_events (mountain_id, kind, start_date, end_date, total_in, details, first_detected_at, updated_at)
    values (m.id, 'health_problem', v_today, v_today, 0,
            jsonb_build_object('headline', v_head, 'lines', to_jsonb(v_lines),
                               'path', '/m/' || m.slug, 'subject', 'Ski Tracker data problem',
                               'audience', 'admin', 'icon', '⚠️', 'incident_kind', p_kind),
            p_now, p_now)
    returning id into v_event;
    insert into ski.health_incidents (mountain_id, kind, opened_at, details, opened_event_id)
    values (m.id, p_kind, p_now, p_details, v_event);

    -- Every ski admin who hasn't opted out. Email goes to their sign-in
    -- address even if snow-alert email is off, so a missing email channel is
    -- made (switched off, so it doesn't start snow alerts). Telegram only if on.
    insert into ski.alert_channels (user_id, kind, enabled)
    select am.user_id, 'email', false
      from public.app_members am
      left join ski.alert_settings st on st.user_id = am.user_id
     where am.app_id = 'ski' and am.role in ('admin', 'owner')
       and coalesce(st.health_enabled, true)
    on conflict (user_id, kind) do nothing;

    with ins as (
      insert into ski.alert_deliveries (event_id, user_id, channel_id, reason, total_in, send_after)
      select v_event, am.user_id, ch.id, 'new', 0,
             ski.alert_send_after(p_now, coalesce(st.quiet_hours, true))
        from public.app_members am
        join ski.alert_channels ch on ch.user_id = am.user_id and (ch.kind = 'email' or ch.enabled)
        left join ski.alert_settings st on st.user_id = am.user_id
       where am.app_id = 'ski' and am.role in ('admin', 'owner')
         and coalesce(st.health_enabled, true)
      returning 1
    )
    select count(*) into v_queued from ins;
    return v_queued;

  elsif not p_active and v_inc.id is not null then
    -- If the problem message hasn't gone out yet (quiet hours), drop it and
    -- send no recovery: nobody heard about it.
    update ski.alert_deliveries
       set status = 'skipped', error = 'recovered before it was sent'
     where event_id = v_inc.opened_event_id and status = 'queued';

    v_head := m.name || ': ' || case p_kind
      when 'no_recent_run' then 'conditions updates are back'
      when 'repeated_errors' then 'conditions checks are working again'
      else 'the report has lifts and trails again'
    end;
    insert into ski.alert_events (mountain_id, kind, start_date, end_date, total_in, details, first_detected_at, updated_at)
    values (m.id, 'health_recovered', v_today, v_today, 0,
            jsonb_build_object('headline', v_head,
                               'lines', jsonb_build_array('Fixed after ' || ski.health_duration(v_inc.opened_at, p_now) || '.'),
                               'path', '/m/' || m.slug, 'subject', 'Ski Tracker data back to normal',
                               'audience', 'admin', 'icon', '✅', 'incident_kind', p_kind),
            p_now, p_now)
    returning id into v_event;
    update ski.health_incidents set resolved_at = p_now, resolved_event_id = v_event where id = v_inc.id;

    -- Only to whoever was told about the problem, on the same channels.
    with told as (
      select distinct dl.user_id, dl.channel_id
        from ski.alert_deliveries dl
       where dl.event_id = v_inc.opened_event_id and dl.status in ('sent', 'sending')
    ),
    ins as (
      insert into ski.alert_deliveries (event_id, user_id, channel_id, reason, total_in, send_after)
      select v_event, t.user_id, t.channel_id, 'new', 0,
             ski.alert_send_after(p_now, coalesce(st.quiet_hours, true))
        from told t
        left join ski.alert_settings st on st.user_id = t.user_id
      returning 1
    )
    select count(*) into v_queued from ins;
    return v_queued;
  end if;

  return 0;
end $$;

-- Checks every active mountain for the three failure kinds. Returns how many
-- deliveries it queued. Safe to run as often as you like.
create function ski.check_health(
  p_now         timestamptz default now(),
  p_stale_hours numeric default 6,
  p_error_runs  integer default 3
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  m        record;
  v_queued integer := 0;
  v_ok     timestamptz;
  v_hours  numeric;
  v_runs   record;
  v_new    record;
  v_prev   record;
  v_open   jsonb;
  v_fields text[];
begin
  for m in select id, timezone from ski.mountains where active loop
    -- No successful run for p_stale_hours operating hours. A mountain that
    -- never had one isn't flagged (nothing to compare with).
    select max(started_at) into v_ok
      from ski.scrape_runs
     where mountain_id = m.id and status in ('ok', 'unchanged') and started_at <= p_now;
    v_hours := case when v_ok is not null
                    then ski.operating_hours_between(v_ok, p_now, m.timezone) end;
    v_queued := v_queued + ski.sync_health_incident(
      m.id, 'no_recent_run', coalesce(v_hours > p_stale_hours, false),
      jsonb_build_object('last_success_at', v_ok, 'operating_hours', round(coalesce(v_hours, 0))),
      p_now);

    -- The last p_error_runs finished runs all failed.
    select count(*) as n,
           bool_and(r.status = 'error') as all_error,
           (array_agg(r.error order by r.started_at desc, r.id desc))[1] as error,
           (array_agg(r.http_status order by r.started_at desc, r.id desc))[1] as http_status
      into v_runs
      from (select sr.id, sr.started_at, sr.status, sr.error, sr.http_status
              from ski.scrape_runs sr
             where sr.mountain_id = m.id and sr.status is not null and sr.started_at <= p_now
             order by sr.started_at desc, sr.id desc
             limit p_error_runs) r;
    v_queued := v_queued + ski.sync_health_incident(
      m.id, 'repeated_errors', v_runs.n = p_error_runs and v_runs.all_error,
      jsonb_build_object('runs', p_error_runs, 'error', left(v_runs.error, 300), 'http_status', v_runs.http_status),
      p_now);

    -- lifts_open / trails_open missing from the newest snapshot. It opens when
    -- the snapshot before had them, and stays open until the fields it named
    -- are back.
    v_new := null; v_prev := null;
    select s.lifts_open, s.trails_open into v_new
      from ski.condition_snapshots s
     where s.mountain_id = m.id and s.observed_at <= p_now
     order by s.observed_at desc, s.id desc limit 1;
    select s.lifts_open, s.trails_open into v_prev
      from ski.condition_snapshots s
     where s.mountain_id = m.id and s.observed_at <= p_now
     order by s.observed_at desc, s.id desc offset 1 limit 1;
    select i.details -> 'fields' into v_open
      from ski.health_incidents i
     where i.mountain_id = m.id and i.kind = 'blank_fields' and i.resolved_at is null;
    if v_open is not null then
      v_fields := array(select f from jsonb_array_elements_text(v_open) f
                         where (f = 'lifts_open' and v_new.lifts_open is null)
                            or (f = 'trails_open' and v_new.trails_open is null));
    else
      v_fields := array_remove(array[
        case when v_new.lifts_open is null and v_prev.lifts_open is not null then 'lifts_open' end,
        case when v_new.trails_open is null and v_prev.trails_open is not null then 'trails_open' end
      ], null);
    end if;
    v_queued := v_queued + ski.sync_health_incident(
      m.id, 'blank_fields', cardinality(v_fields) > 0,
      jsonb_build_object('fields', to_jsonb(v_fields)), p_now);
  end loop;
  return v_queued;
end $$;

revoke all on function ski.health_time(timestamptz, text) from public, anon, authenticated;
revoke all on function ski.health_duration(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function ski.sync_health_incident(bigint, text, boolean, jsonb, timestamptz) from public, anon, authenticated;
revoke all on function ski.check_health(timestamptz, numeric, integer) from public, anon, authenticated;
grant execute on function ski.health_time(timestamptz, text) to service_role;
grant execute on function ski.health_duration(timestamptz, timestamptz) to service_role;
grant execute on function ski.sync_health_incident(bigint, text, boolean, jsonb, timestamptz) to service_role;
grant execute on function ski.check_health(timestamptz, numeric, integer) to service_role;

-- ---------------------------------------------------------------- cron

-- Checks, then wakes the sender only when something is due.
create function ski.run_health_check()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_queued integer;
begin
  v_queued := ski.check_health();
  if exists (select 1 from ski.alert_deliveries
              where status in ('queued', 'sending') and send_after <= now()) then
    perform ski.invoke_notify();
  end if;
  return v_queued;
end $$;

revoke all on function ski.run_health_check() from public, anon, authenticated, service_role;

-- Every 15 minutes, a few minutes after the collector's hourly push.
select cron.schedule('ski-health', '5,20,35,50 * * * *', $$select ski.run_health_check()$$);
