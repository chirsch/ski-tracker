-- The resort sites send Cloudflare's challenge to Supabase's datacenter IPs, so
-- the hourly cron can't fetch the conditions pages. A collector on Chris's PC
-- loads them in a real browser and pushes the HTML to the `ingest` function
-- ({"task": "push"}). The hourly job now only fetches weather.
--
-- cron.schedule with an existing job name updates that job in place.
select cron.schedule(
  'ski-ingest-hourly',
  '7 * * * *',
  $$select ski.invoke_ingest('{"conditions": false}'::jsonb)$$
);
