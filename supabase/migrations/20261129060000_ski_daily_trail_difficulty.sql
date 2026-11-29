-- Trails open by difficulty, one row per mountain, local day and difficulty,
-- for the history chart on the mountain page. Mirrors `trailBreakdown` in
-- packages/core/src/trails.ts:
--   * a trail listed twice in one snapshot (Whiteface repeats its park runs
--     under "Terrain Parks") counts once, and is open if either listing is;
--   * cross-country trails are their own bucket ('nordic'), not alpine terrain;
--   * difficulty is one of easier, more_difficult, most_difficult, expert,
--     other, nordic.
-- max_open is the most trails open at any report that day (like
-- daily_conditions.max_trails_open); total is the day's largest trail count.
-- Only ski.* objects are touched.

create view ski.daily_trail_difficulty with (security_invoker = true) as
with t as (
  select
    cs.mountain_id,
    cs.id as snapshot_id,
    (cs.observed_at at time zone m.timezone)::date as day,
    ts.status,
    lower(btrim(regexp_replace(
      translate(normalize(ts.name, NFKC), E'‘’′', ''''''''),
      '\s+', ' ', 'g'))) as trail_key,
    case
      when ts.area ~* 'cross[[:space:]-]*country|nordic'
        or ts.difficulty ~* 'cross[[:space:]-]*country|nordic' then 'nordic'
      else coalesce(
        (select case
           when d ~ '^easi' or d in ('beginner', 'green') then 'easier'
           when d ~ '^more difficult' or d in ('intermediate', 'blue') then 'more_difficult'
           when d ~ '^most difficult' or d in ('advanced', 'black') then 'most_difficult'
           when d ~ '^expert' or d ~ 'double black' then 'expert'
         end
         from (select btrim(regexp_replace(lower(coalesce(ts.difficulty, '')),
                                           '[^a-z]+', ' ', 'g')) as d) n),
        'other')
    end as difficulty
  from ski.trail_status ts
  join ski.condition_snapshots cs on cs.id = ts.snapshot_id
  join ski.mountains m on m.id = cs.mountain_id
),
per_snapshot as (
  select
    mountain_id,
    day,
    snapshot_id,
    difficulty,
    count(distinct trail_key) filter (where status = 'open') as open,
    count(distinct trail_key) as total
  from t
  group by mountain_id, day, snapshot_id, difficulty
)
select
  mountain_id,
  day,
  difficulty,
  max(open)::int  as max_open,
  max(total)::int as total
from per_snapshot
group by mountain_id, day, difficulty;

-- Same access as the other ski views: signed-in users, rows filtered by the
-- underlying tables' RLS (security_invoker).
revoke all on ski.daily_trail_difficulty from public, anon;
grant select on ski.daily_trail_difficulty to authenticated;
grant select on ski.daily_trail_difficulty to service_role;
