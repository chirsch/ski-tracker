-- Tests for 20261129030000_ski_ingest.sql. Run after ski_schema_test.sql.
\set ON_ERROR_STOP on

-- The RPC writes a snapshot with its lifts and trails, as the service role.
set role service_role;
do $$
declare v_run bigint; v_snap bigint; v_m bigint;
begin
  select id into v_m from ski.mountains where slug = 'belleayre';
  insert into ski.scrape_runs (mountain_id, started_at) values (v_m, '2026-11-29 14:07Z') returning id into v_run;
  v_snap := ski.ingest_conditions(v_m, v_run, '2026-11-29 14:07Z', $j${
    "reportUpdatedAt": "2026-11-29T13:00:00.000Z", "nextReportExpectedAt": null,
    "liftsOpen": 2, "liftsTotal": 8, "trailsOpen": 3, "trailsTotal": 50,
    "baseDepthMinIn": 6, "baseDepthMaxIn": 12.5, "newSnow24hIn": null, "newSnow7dIn": 4,
    "seasonTotalIn": 20, "baseTempF": 28, "summitTempF": 22, "wind": "NW 10",
    "surfacePrimary": "Packed Powder", "surfaceSecondary": null,
    "lifts": [{"name": "Lift A", "type": "Quad", "status": "open", "hours": "9-4"},
              {"name": "Lift B", "type": null, "status": "hold", "hours": null}],
    "trails": [{"name": "Trail 1", "difficulty": "Easier", "status": "open", "area": "Main",
                "groomed": true, "snowmaking": false, "features": ["Groomed", "Night"]}]
  }$j$::jsonb);
  assert (select run_id from ski.condition_snapshots where id = v_snap) = v_run, 'snapshot linked to its run';
  assert (select base_depth_max_in from ski.condition_snapshots where id = v_snap) = 12.5, 'numbers kept';
  assert (select new_snow_24h_in is null from ski.condition_snapshots where id = v_snap), 'null stays null';
  assert (select count(*) from ski.lift_status where snapshot_id = v_snap) = 2, 'two lifts';
  assert (select status from ski.lift_status where snapshot_id = v_snap and name = 'Lift B') = 'hold', 'lift status';
  assert (select features from ski.trail_status where snapshot_id = v_snap) = '{Groomed,Night}', 'trail features';
  assert (select groomed and not snowmaking from ski.trail_status where snapshot_id = v_snap), 'trail flags';

  update ski.scrape_runs set status = 'ok', changes = '{"first snapshot"}' where id = v_run;

  -- A bad lift status rolls the whole snapshot back.
  begin
    perform ski.ingest_conditions(v_m, null, now(), '{"lifts": [{"name": "X", "status": "broken"}]}');
    raise exception 'expected a check violation';
  exception when check_violation then null;
  end;
  assert (select count(*) from ski.condition_snapshots where mountain_id = v_m) = 1, 'no half-written snapshot';
end $$;
reset role;

-- Nobody but the service role can call the RPC; nobody but postgres can call invoke_ingest.
do $$ begin
  assert not has_function_privilege('authenticated', 'ski.ingest_conditions(bigint,bigint,timestamptz,jsonb)', 'execute'), 'authenticated cannot ingest';
  assert not has_function_privilege('anon', 'ski.ingest_conditions(bigint,bigint,timestamptz,jsonb)', 'execute'), 'anon cannot ingest';
  assert has_function_privilege('service_role', 'ski.ingest_conditions(bigint,bigint,timestamptz,jsonb)', 'execute'), 'service_role can ingest';
  assert not has_function_privilege('authenticated', 'ski.invoke_ingest(jsonb)', 'execute'), 'authenticated cannot invoke';
  assert not has_function_privilege('service_role', 'ski.invoke_ingest(jsonb)', 'execute'), 'service_role cannot invoke';
end $$;

-- Members can read the new column.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
do $$ begin
  assert (select changes from ski.scrape_runs where changes is not null limit 1) = '{"first snapshot"}', 'member reads changes';
end $$;
reset role;

-- Cron jobs: hourly at :07 and a daily prune; Mixtionary-style jobs untouched.
do $$ begin
  assert (select schedule from cron.job where jobname = 'ski-ingest-hourly') = '7 * * * *', 'hourly at minute 7';
  assert (select command from cron.job where jobname = 'ski-ingest-hourly') like '%"conditions": false%', 'hourly job is weather only';
  assert (select count(*) from cron.job where jobname = 'ski-ingest-hourly') = 1, 'one hourly job';
  assert (select command from cron.job where jobname = 'ski-prune-raw-daily') like '%prune%', 'daily prune';
end $$;

-- invoke_ingest refuses to run without its Vault secrets ...
do $$ begin
  perform ski.invoke_ingest();
  raise exception 'expected missing-secret error';
exception when raise_exception then
  if sqlerrm not like '%Vault secrets%' then raise; end if;
end $$;

-- ... and sends the secret header to the function URL once they exist.
insert into vault.decrypted_secrets values ('ski_project_url', 'https://example.supabase.co/'), ('ski_ingest_secret', 's3cret');
do $$
declare r net.http_request_queue;
begin
  perform ski.invoke_ingest('{"task": "prune"}');
  select * into r from net.http_request_queue order by id desc limit 1;
  assert r.url = 'https://example.supabase.co/functions/v1/ingest', 'function url';
  assert r.headers ->> 'x-ingest-secret' = 's3cret', 'secret header';
  assert r.body = '{"task": "prune"}', 'body passed through';
  assert r.timeout_milliseconds >= 120000, 'long timeout';
end $$;

-- The function's secret check.
do $$ begin
  assert ski.ingest_secret_matches('s3cret'), 'right secret';
  assert not ski.ingest_secret_matches('wrong'), 'wrong secret';
  assert not ski.ingest_secret_matches(null), 'no secret';
  assert has_function_privilege('service_role', 'ski.ingest_secret_matches(text)', 'execute'), 'service_role checks';
  assert not has_function_privilege('anon', 'ski.ingest_secret_matches(text)', 'execute'), 'anon cannot probe';
  assert not has_function_privilege('authenticated', 'ski.ingest_secret_matches(text)', 'execute'), 'members cannot probe';
end $$;

select 'ski_ingest_test: ok';
