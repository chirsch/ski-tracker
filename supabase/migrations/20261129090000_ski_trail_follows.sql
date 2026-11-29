-- Followed trails: a ski member follows single trails ("runs") and hears when
-- one opens, closes or goes on hold.
--
--   * ski.trail_key(name): the trail's identity within a mountain. It is the
--     same normalisation as `trailKey` in packages/core/src/trails.ts and as
--     ski.daily_trail_difficulty, so a trail listed twice (Whiteface's park
--     runs) or renamed only in case, curly quotes or spacing is still one trail.
--   * ski.trail_follows: one row per (user, mountain, trail key). Own rows only,
--     while the user is a ski member. Gone with the user or the mountain.
--   * ski.trail_changes: every status (and grooming) change of a trail between
--     a mountain's consecutive snapshots that list trails. Written only by the
--     trigger on ski.trail_status; ski members can read it.
--   * Alerts: when a followed trail's status changes, its followers get one
--     message per snapshot through the snow-alert sender (migration
--     20261129080000_ski_alerts.sql): a ski.alert_events row of kind
--     'trail_status' with prebuilt text, and a ski.alert_deliveries row per
--     enabled channel, held for quiet hours like the snow alerts.
--
-- Everything is in `ski`; nothing in `public` changes.

create function ski.trail_key(p_name text)
returns text
language sql
immutable
strict
parallel safe
set search_path = ''
as $$
  select lower(btrim(regexp_replace(
    translate(normalize(p_name, NFKC), E'‘’′', ''''''''),
    '\s+', ' ', 'g')))
$$;

grant execute on function ski.trail_key(text) to authenticated, service_role;

-- ---------------------------------------------------------------- follows

create table ski.trail_follows (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  mountain_id bigint not null references ski.mountains (id) on delete cascade,
  -- The trail's name as shown when it was followed (for emails and lists).
  trail_name  text not null check (length(btrim(trail_name)) between 1 and 200),
  trail_key   text generated always as (ski.trail_key(trail_name)) stored,
  created_at  timestamptz not null default now(),
  primary key (user_id, mountain_id, trail_key)
);

create index trail_follows_mountain_key_idx on ski.trail_follows (mountain_id, trail_key);

alter table ski.trail_follows enable row level security;

grant select, insert, delete on ski.trail_follows to authenticated;
grant all on ski.trail_follows to service_role;

create policy "Members read own trail follows" on ski.trail_follows
  for select to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Members follow trails" on ski.trail_follows
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_app_access('ski')));
create policy "Members unfollow trails" on ski.trail_follows
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select public.has_app_access('ski')));

-- ---------------------------------------------------------------- change log

create table ski.trail_changes (
  id               bigint generated always as identity primary key,
  mountain_id      bigint not null references ski.mountains (id) on delete cascade,
  snapshot_id      bigint not null references ski.condition_snapshots (id) on delete cascade,
  prev_snapshot_id bigint references ski.condition_snapshots (id) on delete set null,
  observed_at      timestamptz not null,
  trail_key        text not null,
  trail_name       text not null,
  field            text not null check (field in ('status', 'groomed')),
  old_value        text,
  new_value        text,
  unique (snapshot_id, trail_key, field)
);

create index trail_changes_mountain_key_idx on ski.trail_changes (mountain_id, trail_key, observed_at desc);

alter table ski.trail_changes enable row level security;

revoke all on ski.trail_changes from public, anon;
grant select on ski.trail_changes to authenticated;
grant all on ski.trail_changes to service_role;

create policy "Ski members read" on ski.trail_changes
  for select to authenticated using ((select public.has_app_access('ski')));

-- ---------------------------------------------------------------- alerts

create function ski.trail_status_label(p_status text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_status
    when 'open' then 'open' when 'closed' then 'closed' when 'hold' then 'on hold'
    else 'unknown' end
$$;

-- Queues one 'trail_status' alert per follower per snapshot for the status
-- changes recorded for those snapshots. Only current ski members with an
-- enabled channel get one. Running it twice for a snapshot queues nothing new.
-- Returns how many deliveries it queued.
create function ski.queue_trail_alerts(p_snapshot_ids bigint[], p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r        record;
  v_event  bigint;
  v_n      integer;
  v_queued integer := 0;
begin
  for r in
    select c.snapshot_id, c.mountain_id, m.name as mountain, m.slug,
           (c.observed_at at time zone m.timezone)::date as day,
           f.user_id,
           coalesce(s.quiet_hours, true) as quiet,
           -- Followed trails' changes, ordered by name.
           array_agg(c.trail_name order by c.trail_name) as names,
           array_agg(format('%s: %s → %s', c.trail_name,
                            ski.trail_status_label(c.old_value),
                            ski.trail_status_label(c.new_value))
                     order by c.trail_name) as lines,
           (array_agg(c.new_value order by c.trail_name))[1] as first_new
      from ski.trail_changes c
      join ski.mountains m on m.id = c.mountain_id
      join ski.trail_follows f on f.mountain_id = c.mountain_id and f.trail_key = c.trail_key
      join public.app_members am on am.user_id = f.user_id and am.app_id = 'ski'
      left join ski.alert_settings s on s.user_id = f.user_id
     where c.snapshot_id = any (p_snapshot_ids)
       and c.field = 'status'
       and exists (select 1 from ski.alert_channels ch where ch.user_id = f.user_id and ch.enabled)
       and not exists (
         select 1 from ski.alert_events e
          join ski.alert_deliveries d on d.event_id = e.id and d.user_id = f.user_id
          where e.mountain_id = c.mountain_id and e.kind = 'trail_status'
            and (e.details ->> 'snapshot_id')::bigint = c.snapshot_id)
     group by c.snapshot_id, c.mountain_id, m.name, m.slug, m.timezone, c.observed_at, f.user_id, s.quiet_hours
  loop
    insert into ski.alert_events (mountain_id, kind, start_date, end_date, total_in, details)
    values (r.mountain_id, 'trail_status', r.day, r.day, 0, jsonb_build_object(
      'headline', case when cardinality(r.names) = 1
        then format('%s: %s is now %s', r.mountain, r.names[1], ski.trail_status_label(r.first_new))
        else format('%s: %s trails you follow changed', r.mountain, cardinality(r.names)) end,
      'lines', to_jsonb(r.lines),
      'path', '/m/' || r.slug,
      'snapshot_id', r.snapshot_id))
    returning id into v_event;

    insert into ski.alert_deliveries (event_id, user_id, channel_id, reason, total_in, send_after)
    select v_event, r.user_id, ch.id, 'new', 0, ski.alert_send_after(p_now, r.quiet)
      from ski.alert_channels ch
     where ch.user_id = r.user_id and ch.enabled;
    get diagnostics v_n = row_count;
    v_queued := v_queued + v_n;
  end loop;
  return v_queued;
end $$;

revoke all on function ski.trail_status_label(text) from public, anon;
grant execute on function ski.trail_status_label(text) to authenticated, service_role;
revoke all on function ski.queue_trail_alerts(bigint[], timestamptz) from public, anon, authenticated;
grant execute on function ski.queue_trail_alerts(bigint[], timestamptz) to service_role;

-- Compares each new snapshot's trails with the mountain's previous snapshot
-- that listed trails. A trail listed twice in one snapshot counts once, with
-- the more open of its statuses (open > hold > closed), like `dedupeTrails`.
-- Trails that appear or disappear between snapshots are not changes, so a
-- parser hiccup that drops trails doesn't look like closures.
create function ski.record_trail_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  with snaps as (
    select distinct cs.id, cs.mountain_id, cs.observed_at,
      (select p.id from ski.condition_snapshots p
        where p.mountain_id = cs.mountain_id
          and (p.observed_at, p.id) < (cs.observed_at, cs.id)
          and exists (select 1 from ski.trail_status pt where pt.snapshot_id = p.id)
        order by p.observed_at desc, p.id desc
        limit 1) as prev_id
    from new_rows n
    join ski.condition_snapshots cs on cs.id = n.snapshot_id
  ),
  cur as (
    select s.id as snapshot_id, ski.trail_key(n.name) as trail_key,
      min(n.name) as trail_name,
      max(case n.status when 'open' then 3 when 'hold' then 2 when 'closed' then 1 else 0 end) as rank,
      bool_or(n.groomed) as groomed
    from new_rows n join snaps s on s.id = n.snapshot_id
    group by s.id, ski.trail_key(n.name)
  ),
  prev as (
    select s.id as snapshot_id, ski.trail_key(t.name) as trail_key,
      max(case t.status when 'open' then 3 when 'hold' then 2 when 'closed' then 1 else 0 end) as rank,
      bool_or(t.groomed) as groomed
    from snaps s join ski.trail_status t on t.snapshot_id = s.prev_id
    group by s.id, ski.trail_key(t.name)
  ),
  diff as (
    select s.mountain_id, s.id as snapshot_id, s.prev_id, s.observed_at,
      c.trail_key, c.trail_name,
      p.rank as old_rank, c.rank as new_rank,
      p.groomed as old_groomed, c.groomed as new_groomed
    from cur c
    join snaps s on s.id = c.snapshot_id
    join prev p on p.snapshot_id = c.snapshot_id and p.trail_key = c.trail_key
  )
  insert into ski.trail_changes
    (mountain_id, snapshot_id, prev_snapshot_id, observed_at, trail_key, trail_name, field, old_value, new_value)
  select mountain_id, snapshot_id, prev_id, observed_at, trail_key, trail_name, 'status',
         (array['closed', 'hold', 'open'])[nullif(old_rank, 0)],
         (array['closed', 'hold', 'open'])[nullif(new_rank, 0)]
    from diff where old_rank <> new_rank
  union all
  select mountain_id, snapshot_id, prev_id, observed_at, trail_key, trail_name, 'groomed',
         old_groomed::text, new_groomed::text
    from diff where old_groomed <> new_groomed
  on conflict (snapshot_id, trail_key, field) do nothing;

  perform ski.queue_trail_alerts(array(select distinct snapshot_id from new_rows));
  return null;
end $$;

revoke all on function ski.record_trail_changes() from public, anon, authenticated;

create trigger record_trail_changes
  after insert on ski.trail_status
  referencing new table as new_rows
  for each statement execute function ski.record_trail_changes();
