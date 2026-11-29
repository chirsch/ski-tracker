-- Ski Tracker data model (T2). Everything lives in the `ski` schema; the
-- `public` schema belongs to Mixtionary and is not touched here.
--
-- Access:
--   * Reads need public.has_app_access('ski') (any ski member).
--   * ski.mountains can be changed by ski admins.
--   * Time-series tables have no write policy: only the service role (the
--     ingest Edge Function) writes them, because it bypasses RLS.
--   * anon gets nothing.

create schema ski;

grant usage on schema ski to authenticated, service_role;

-- ---------------------------------------------------------------- reference data

create table ski.mountains (
  id             bigint generated always as identity primary key,
  slug           text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name           text not null,
  region         text not null,
  state          text not null,
  lat            double precision not null check (lat between -90 and 90),
  lon            double precision not null check (lon between -180 and 180),
  base_elev_ft   integer not null,
  summit_elev_ft integer not null check (summit_elev_ft > base_elev_ft),
  timezone       text not null default 'America/New_York',
  conditions_url text not null,
  tickets_url    text,
  adapter        text not null,
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------- ingestion log

create table ski.scrape_runs (
  id                bigint generated always as identity primary key,
  mountain_id       bigint not null references ski.mountains (id) on delete cascade,
  started_at        timestamptz not null default now(),
  finished_at       timestamptz,
  status            text check (status in ('ok', 'error', 'unchanged')),
  http_status       integer,
  report_updated_at timestamptz,
  content_hash      text,
  raw_path          text,
  error             text
);
create index scrape_runs_mountain_started_idx on ski.scrape_runs (mountain_id, started_at desc);

-- ---------------------------------------------------------------- conditions

create table ski.condition_snapshots (
  id                      bigint generated always as identity primary key,
  mountain_id             bigint not null references ski.mountains (id) on delete cascade,
  run_id                  bigint unique references ski.scrape_runs (id) on delete set null,
  observed_at             timestamptz not null default now(),
  report_updated_at       timestamptz,
  -- ORDA shows "Expected at: …" before the morning report (see the T3 parser).
  next_report_expected_at timestamptz,
  lifts_open              integer,
  lifts_total             integer,
  trails_open             integer,
  trails_total            integer,
  base_depth_min_in       numeric,
  base_depth_max_in       numeric,
  new_snow_24h_in         numeric,
  new_snow_7d_in          numeric,
  season_total_in         numeric,
  base_temp_f             numeric,
  summit_temp_f           numeric,
  wind                    text,
  surface_primary         text,
  surface_secondary       text
);
create index condition_snapshots_mountain_observed_idx on ski.condition_snapshots (mountain_id, observed_at desc);

create table ski.lift_status (
  id          bigint generated always as identity primary key,
  snapshot_id bigint not null references ski.condition_snapshots (id) on delete cascade,
  name        text not null,
  type        text,
  status      text check (status in ('open', 'closed', 'hold')),
  hours       text
);
create index lift_status_snapshot_idx on ski.lift_status (snapshot_id);

create table ski.trail_status (
  id          bigint generated always as identity primary key,
  snapshot_id bigint not null references ski.condition_snapshots (id) on delete cascade,
  name        text not null,
  difficulty  text,
  status      text check (status in ('open', 'closed', 'hold')),
  -- Mountain area / tab the trail is listed under, e.g. "North Side".
  area        text,
  groomed     boolean not null default false,
  snowmaking  boolean not null default false,
  features    text[] not null default '{}'
);
create index trail_status_snapshot_idx on ski.trail_status (snapshot_id);

-- ---------------------------------------------------------------- weather

create table ski.weather_observations (
  id           bigint generated always as identity primary key,
  mountain_id  bigint not null references ski.mountains (id) on delete cascade,
  observed_at  timestamptz not null,
  elevation    text not null check (elevation in ('base', 'summit')),
  temp_f       numeric,
  feels_like_f numeric,
  wind_mph     numeric,
  gust_mph     numeric,
  wind_dir     numeric check (wind_dir between 0 and 360),
  precip_in    numeric,
  snowfall_in  numeric,
  weather_code integer,
  unique (mountain_id, elevation, observed_at)
);
create index weather_observations_mountain_observed_idx on ski.weather_observations (mountain_id, observed_at desc);

-- Every fetch is kept so forecasts can be compared with what happened.
create table ski.forecasts (
  id            bigint generated always as identity primary key,
  mountain_id   bigint not null references ski.mountains (id) on delete cascade,
  fetched_at    timestamptz not null,
  elevation     text not null check (elevation in ('base', 'summit')),
  forecast_date date not null,
  hi_f          numeric,
  lo_f          numeric,
  snowfall_in   numeric,
  precip_prob   numeric check (precip_prob between 0 and 100),
  wind_max_mph  numeric,
  weather_code  integer,
  unique (mountain_id, elevation, fetched_at, forecast_date)
);
create index forecasts_mountain_fetched_idx on ski.forecasts (mountain_id, fetched_at desc);

-- ---------------------------------------------------------------- tickets

create table ski.ticket_prices (
  id          bigint generated always as identity primary key,
  mountain_id bigint not null references ski.mountains (id) on delete cascade,
  observed_at timestamptz not null default now(),
  ski_date    date not null,
  product     text not null,
  price_usd   numeric(8, 2) check (price_usd >= 0),
  source      text not null,
  unique (mountain_id, product, ski_date, observed_at)
);
create index ticket_prices_mountain_observed_idx on ski.ticket_prices (mountain_id, observed_at desc);
create index ticket_prices_mountain_ski_date_idx on ski.ticket_prices (mountain_id, ski_date);

-- ---------------------------------------------------------------- views
-- security_invoker makes the caller's RLS apply to the underlying tables.

-- One row per active mountain, with its newest snapshot (null columns until
-- the first snapshot exists) and its newest scrape run.
create view ski.latest_conditions with (security_invoker = true) as
select
  m.id   as mountain_id,
  m.slug,
  m.name,
  m.region,
  m.state,
  m.timezone,
  s.id   as snapshot_id,
  s.observed_at,
  s.report_updated_at,
  s.next_report_expected_at,
  s.lifts_open,
  s.lifts_total,
  s.trails_open,
  s.trails_total,
  s.base_depth_min_in,
  s.base_depth_max_in,
  s.new_snow_24h_in,
  s.new_snow_7d_in,
  s.season_total_in,
  s.base_temp_f,
  s.summit_temp_f,
  s.wind,
  s.surface_primary,
  s.surface_secondary,
  r.started_at as last_run_at,
  r.status     as last_run_status
from ski.mountains m
left join lateral (
  select * from ski.condition_snapshots cs
   where cs.mountain_id = m.id
   order by cs.observed_at desc, cs.id desc
   limit 1
) s on true
left join lateral (
  select sr.started_at, sr.status from ski.scrape_runs sr
   where sr.mountain_id = m.id
   order by sr.started_at desc, sr.id desc
   limit 1
) r on true
where m.active;

-- One row per mountain per local calendar day (in the mountain's time zone).
-- Values are from the day's last snapshot; the max_* columns are the day's peaks.
create view ski.daily_conditions with (security_invoker = true) as
with d as (
  select
    cs.*,
    (cs.observed_at at time zone m.timezone)::date as day
  from ski.condition_snapshots cs
  join ski.mountains m on m.id = cs.mountain_id
)
select distinct on (d.mountain_id, d.day)
  d.mountain_id,
  d.day,
  d.id as snapshot_id,
  d.observed_at,
  d.lifts_open,
  d.lifts_total,
  d.trails_open,
  d.trails_total,
  d.base_depth_min_in,
  d.base_depth_max_in,
  d.new_snow_24h_in,
  d.new_snow_7d_in,
  d.season_total_in,
  d.base_temp_f,
  d.summit_temp_f,
  d.surface_primary,
  max(d.lifts_open)      over w as max_lifts_open,
  max(d.trails_open)     over w as max_trails_open,
  max(d.new_snow_24h_in) over w as max_new_snow_24h_in
from d
window w as (partition by d.mountain_id, d.day)
order by d.mountain_id, d.day, d.observed_at desc, d.id desc;

-- ---------------------------------------------------------------- privileges + RLS

revoke all on all tables in schema ski from public, anon;
grant select on all tables in schema ski to authenticated;
grant insert, update, delete on ski.mountains to authenticated;
grant all on all tables in schema ski to service_role;
grant usage, select on all sequences in schema ski to service_role;

alter default privileges in schema ski grant all on tables to service_role;
alter default privileges in schema ski grant usage, select on sequences to service_role;

alter table ski.mountains            enable row level security;
alter table ski.scrape_runs          enable row level security;
alter table ski.condition_snapshots  enable row level security;
alter table ski.lift_status          enable row level security;
alter table ski.trail_status         enable row level security;
alter table ski.weather_observations enable row level security;
alter table ski.forecasts            enable row level security;
alter table ski.ticket_prices        enable row level security;

create policy "Ski members read" on ski.mountains            for select to authenticated using ((select public.has_app_access('ski')));
create policy "Ski members read" on ski.scrape_runs          for select to authenticated using ((select public.has_app_access('ski')));
create policy "Ski members read" on ski.condition_snapshots  for select to authenticated using ((select public.has_app_access('ski')));
create policy "Ski members read" on ski.lift_status          for select to authenticated using ((select public.has_app_access('ski')));
create policy "Ski members read" on ski.trail_status         for select to authenticated using ((select public.has_app_access('ski')));
create policy "Ski members read" on ski.weather_observations for select to authenticated using ((select public.has_app_access('ski')));
create policy "Ski members read" on ski.forecasts            for select to authenticated using ((select public.has_app_access('ski')));
create policy "Ski members read" on ski.ticket_prices        for select to authenticated using ((select public.has_app_access('ski')));

create policy "Ski admins add mountains" on ski.mountains
  for insert to authenticated with check ((select public.has_app_access('ski', 'admin')));
create policy "Ski admins change mountains" on ski.mountains
  for update to authenticated
  using ((select public.has_app_access('ski', 'admin')))
  with check ((select public.has_app_access('ski', 'admin')));
create policy "Ski admins remove mountains" on ski.mountains
  for delete to authenticated using ((select public.has_app_access('ski', 'admin')));

-- ---------------------------------------------------------------- storage

-- Raw HTML archive, written by the ingest function as ski-raw/<slug>/<ts>.html.
-- Private, and no storage.objects policies: only the service role can use it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ski-raw', 'ski-raw', false, 5242880, array['text/html', 'application/json'])
on conflict (id) do nothing;
