-- NWS winter weather alerts per mountain (T18, issue #38).
--
-- The hourly `ingest` run asks api.weather.gov for the active alerts at each
-- mountain's point, keeps the winter-relevant ones (packages/core
-- weather/nws.ts) and hands them to ski.sync_weather_alerts, which upserts
-- them and marks any alert that dropped out of the feed as cleared. The site
-- reads ski.active_weather_alerts. Everything is in `ski`; nothing in `public`
-- changes.

create table ski.weather_alerts (
  id            bigint generated always as identity primary key,
  mountain_id   bigint not null references ski.mountains (id) on delete cascade,
  -- CAP identifier from NWS, e.g. urn:oid:2.49.0.1.840.0.….003.1
  nws_id        text not null,
  event         text not null,
  severity      text not null default 'Unknown'
                check (severity in ('Extreme', 'Severe', 'Moderate', 'Minor', 'Unknown')),
  headline      text,
  onset         timestamptz,
  -- When the hazard ends (NWS `ends`, else the message's `expires`).
  ends          timestamptz,
  -- Last fetch that still listed the alert.
  fetched_at    timestamptz not null,
  first_seen_at timestamptz not null default now(),
  -- First fetch that no longer listed it (replaced, cancelled or over).
  cleared_at    timestamptz,
  unique (mountain_id, nws_id)
);

create index weather_alerts_open_idx on ski.weather_alerts (mountain_id) where cleared_at is null;

alter table ski.weather_alerts enable row level security;

revoke all on ski.weather_alerts from public, anon;
grant select on ski.weather_alerts to authenticated;
grant all on ski.weather_alerts to service_role;

create policy "Ski members read" on ski.weather_alerts
  for select to authenticated using ((select public.has_app_access('ski')));

-- Alerts in effect now: still in the latest fetch and not past their end.
create view ski.active_weather_alerts with (security_invoker = true) as
select id, mountain_id, nws_id, event, severity, headline, onset, ends, fetched_at, first_seen_at
  from ski.weather_alerts
 where cleared_at is null
   and (ends is null or ends > now());

revoke all on ski.active_weather_alerts from public, anon;
grant select on ski.active_weather_alerts to authenticated;
grant all on ski.active_weather_alerts to service_role;

-- Replaces one mountain's open alerts with what NWS lists now. p_alerts is a
-- JSON array of {nws_id, event, severity, headline, onset, ends}; an empty
-- array clears them all. Returns how many alerts are open afterwards.
create function ski.sync_weather_alerts(
  p_mountain_id bigint,
  p_fetched_at timestamptz,
  p_alerts jsonb
) returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_open integer;
begin
  if jsonb_typeof(p_alerts) is distinct from 'array' then
    raise exception 'p_alerts must be a JSON array';
  end if;

  insert into ski.weather_alerts as w
    (mountain_id, nws_id, event, severity, headline, onset, ends, fetched_at, first_seen_at)
  select p_mountain_id, a.nws_id, a.event, coalesce(a.severity, 'Unknown'), a.headline,
         a.onset, a.ends, p_fetched_at, p_fetched_at
    from jsonb_to_recordset(p_alerts)
         as a(nws_id text, event text, severity text, headline text, onset timestamptz, ends timestamptz)
  on conflict (mountain_id, nws_id) do update
     set event = excluded.event,
         severity = excluded.severity,
         headline = excluded.headline,
         onset = excluded.onset,
         ends = excluded.ends,
         fetched_at = excluded.fetched_at,
         cleared_at = null;

  update ski.weather_alerts w
     set cleared_at = p_fetched_at
   where w.mountain_id = p_mountain_id
     and w.cleared_at is null
     and w.nws_id not in (select a ->> 'nws_id' from jsonb_array_elements(p_alerts) a);

  select count(*) into v_open
    from ski.weather_alerts w
   where w.mountain_id = p_mountain_id and w.cleared_at is null;
  return v_open;
end;
$$;

revoke all on function ski.sync_weather_alerts(bigint, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function ski.sync_weather_alerts(bigint, timestamptz, jsonb) to service_role;
