-- Forecast vs actual (T19). One row per mountain, elevation, forecast day and
-- lead time (1-7 days out), pairing what Open-Meteo forecast with what
-- happened, for the accuracy section on the mountain page. The error stats
-- are worked out in the app (lib/mountain/accuracy.ts), not here.
--
-- Columns:
--   * lead_days: forecast_date minus the local date of the fetch.
--   * forecast_*: from one fetch per lead time: the first fetch from 06:00
--     local that day (the forecast you'd read in the morning), else that
--     day's earliest fetch.
--   * model_*: Open-Meteo's own value for the day, from its last fetch on
--     the day itself, which by evening covers mostly past hours. Null unless
--     that fetch was at 18:00 local or later. (weather_observations isn't
--     summed for snowfall: it holds one "current" reading an hour, and
--     Open-Meteo's current snowfall covers only the preceding 15 minutes.)
--   * reported_snow_in: the resort's 24h new snow from the NEXT day's
--     report (daily_conditions.max_new_snow_24h_in on forecast_date + 1).
--     The morning report covers roughly 7 AM to 7 AM, so the next day's
--     report overlaps the forecast day the most. Same for base and summit.
-- Days without a fetch or a report give nulls, not missing rows, as long as
-- the forecast exists. Only ski.* objects are touched.

create view ski.forecast_accuracy with (security_invoker = true) as
with f as (
  select
    fc.mountain_id,
    fc.elevation,
    fc.forecast_date,
    fc.fetched_at,
    (fc.fetched_at at time zone m.timezone) as fetched_local,
    fc.forecast_date - (fc.fetched_at at time zone m.timezone)::date as lead_days,
    fc.snowfall_in,
    fc.hi_f,
    fc.lo_f
  from ski.forecasts fc
  join ski.mountains m on m.id = fc.mountain_id
),
morning as (
  select distinct on (mountain_id, elevation, forecast_date, lead_days) *
  from f
  where lead_days between 1 and 7
  order by mountain_id, elevation, forecast_date, lead_days,
           (extract(hour from fetched_local) < 6), fetched_at
),
model as (
  select distinct on (mountain_id, elevation, forecast_date) *
  from f
  where lead_days = 0
  order by mountain_id, elevation, forecast_date, fetched_at desc
)
select
  p.mountain_id,
  p.elevation,
  p.forecast_date as day,
  p.lead_days::int as lead_days,
  p.fetched_at,
  p.snowfall_in as forecast_snowfall_in,
  p.hi_f        as forecast_hi_f,
  p.lo_f        as forecast_lo_f,
  a.snowfall_in as model_snowfall_in,
  a.hi_f        as model_hi_f,
  a.lo_f        as model_lo_f,
  r.max_new_snow_24h_in as reported_snow_in
from morning p
left join model a
  on a.mountain_id = p.mountain_id
 and a.elevation = p.elevation
 and a.forecast_date = p.forecast_date
 and extract(hour from a.fetched_local) >= 18
left join ski.daily_conditions r
  on r.mountain_id = p.mountain_id
 and r.day = p.forecast_date + 1;

-- Same access as the other ski views: signed-in users, rows filtered by the
-- underlying tables' RLS (security_invoker).
revoke all on ski.forecast_accuracy from public, anon;
grant select on ski.forecast_accuracy to authenticated;
grant select on ski.forecast_accuracy to service_role;
