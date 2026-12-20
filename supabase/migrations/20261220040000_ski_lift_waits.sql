-- Lift-line wait times, where the resort publishes them.
--
-- Vail's terrain feed (WaitTimeInMinutes) and Boyne's report (skierWaitTime)
-- carry a live wait per lift. Waits change every fetch, so they don't belong in
-- ski.lift_status (snapshots are stored only when the report changes). Ingest
-- appends one row per open lift with a published wait on every run instead,
-- which also builds the history for "typical wait at this hour" later.
--
-- Shared-project footprint: one new table in `ski`. Nothing in `public`.

create table ski.lift_waits (
  id            bigint generated always as identity primary key,
  mountain_id   bigint not null references ski.mountains (id) on delete cascade,
  observed_at   timestamptz not null,
  lift_name     text not null,
  wait_minutes  smallint not null check (wait_minutes between 0 and 180)
);
create index lift_waits_mountain_observed_idx on ski.lift_waits (mountain_id, observed_at desc);

alter table ski.lift_waits enable row level security;

-- Members read. Only ingest (service role) writes.
grant select on ski.lift_waits to authenticated;
grant all on ski.lift_waits to service_role;

create policy "Ski members read" on ski.lift_waits
  for select to authenticated using ((select public.has_app_access('ski')));
