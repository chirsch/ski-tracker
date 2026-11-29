-- T5: hourly ingestion. Adds the RPC the `ingest` Edge Function uses to write a
-- snapshot atomically, and the pg_cron jobs that call the function.
--
-- Shared-project footprint (outside `ski`):
--   * enables the pg_net extension (schema `net`), which pg_cron needs to call
--     the Edge Function. pg_cron itself is already on (Mixtionary uses it).
--   * adds two cron jobs, both named `ski-*`. Mixtionary's job is untouched.
--   * reads two Vault secrets, `ski_project_url` and `ski_ingest_secret`. They
--     are created per environment, never in a migration
--     (see supabase/functions/ingest/README.md).

create extension if not exists pg_net;

-- What changed since the previous ok snapshot, e.g. {"lifts open 2 → 4"}.
-- Null for unchanged and error runs. Feeds the cadence review (T12).
alter table ski.scrape_runs add column changes text[];

-- ---------------------------------------------------------------- snapshot RPC

-- Inserts one condition snapshot with its lifts and trails in a single
-- transaction, so a half-written snapshot can't exist. `p_report` is a
-- ConditionsReport from packages/core (camelCase keys).
create function ski.ingest_conditions(
  p_mountain_id bigint,
  p_run_id      bigint,
  p_observed_at timestamptz,
  p_report      jsonb
) returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id bigint;
begin
  insert into ski.condition_snapshots (
    mountain_id, run_id, observed_at, report_updated_at, next_report_expected_at,
    lifts_open, lifts_total, trails_open, trails_total,
    base_depth_min_in, base_depth_max_in, new_snow_24h_in, new_snow_7d_in, season_total_in,
    base_temp_f, summit_temp_f, wind, surface_primary, surface_secondary
  ) values (
    p_mountain_id, p_run_id, p_observed_at,
    (p_report ->> 'reportUpdatedAt')::timestamptz,
    (p_report ->> 'nextReportExpectedAt')::timestamptz,
    (p_report ->> 'liftsOpen')::integer,
    (p_report ->> 'liftsTotal')::integer,
    (p_report ->> 'trailsOpen')::integer,
    (p_report ->> 'trailsTotal')::integer,
    (p_report ->> 'baseDepthMinIn')::numeric,
    (p_report ->> 'baseDepthMaxIn')::numeric,
    (p_report ->> 'newSnow24hIn')::numeric,
    (p_report ->> 'newSnow7dIn')::numeric,
    (p_report ->> 'seasonTotalIn')::numeric,
    (p_report ->> 'baseTempF')::numeric,
    (p_report ->> 'summitTempF')::numeric,
    p_report ->> 'wind',
    p_report ->> 'surfacePrimary',
    p_report ->> 'surfaceSecondary'
  )
  returning id into v_id;

  insert into ski.lift_status (snapshot_id, name, type, status, hours)
  select v_id, l ->> 'name', l ->> 'type', l ->> 'status', l ->> 'hours'
    from jsonb_array_elements(coalesce(p_report -> 'lifts', '[]'::jsonb)) l;

  insert into ski.trail_status (snapshot_id, name, difficulty, status, area, groomed, snowmaking, features)
  select v_id, t ->> 'name', t ->> 'difficulty', t ->> 'status', t ->> 'area',
         coalesce((t ->> 'groomed')::boolean, false),
         coalesce((t ->> 'snowmaking')::boolean, false),
         coalesce(array(select jsonb_array_elements_text(t -> 'features')), '{}')
    from jsonb_array_elements(coalesce(p_report -> 'trails', '[]'::jsonb)) t;

  return v_id;
end $$;

revoke all on function ski.ingest_conditions(bigint, bigint, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function ski.ingest_conditions(bigint, bigint, timestamptz, jsonb) to service_role;

-- ---------------------------------------------------------------- cron

-- The function checks the caller's `x-ingest-secret` against Vault, so the
-- secret lives in one place and never has to be copied into function settings.
create function ski.ingest_secret_matches(p_secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select decrypted_secret = p_secret from vault.decrypted_secrets where name = 'ski_ingest_secret'),
    false)
$$;

revoke all on function ski.ingest_secret_matches(text) from public, anon, authenticated;
grant execute on function ski.ingest_secret_matches(text) to service_role;

-- Calls the `ingest` Edge Function with the shared secret header. Only the cron
-- jobs (running as postgres) call this; nobody else can execute it.
create function ski.invoke_ingest(p_body jsonb default '{}'::jsonb)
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
    raise exception 'ski.invoke_ingest: Vault secrets ski_project_url and ski_ingest_secret must both exist';
  end if;
  return net.http_post(
    url                  := rtrim(v_url, '/') || '/functions/v1/ingest',
    body                 := p_body,
    headers              := jsonb_build_object('Content-Type', 'application/json', 'x-ingest-secret', v_secret),
    -- An ingest run fetches 3 pages and Open-Meteo; give it far more than it needs.
    timeout_milliseconds := 150000
  );
end $$;

revoke all on function ski.invoke_ingest(jsonb) from public, anon, authenticated, service_role;

-- Hourly at minute 7.
select cron.schedule('ski-ingest-hourly', '7 * * * *', $$select ski.invoke_ingest()$$);

-- Daily at 08:23 UTC (03:23 Eastern): the function deletes ski-raw objects older
-- than 60 days through the Storage API (Supabase blocks direct deletes from
-- storage.objects, so this can't be plain SQL).
select cron.schedule('ski-prune-raw-daily', '23 8 * * *', $$select ski.invoke_ingest('{"task": "prune"}'::jsonb)$$);
