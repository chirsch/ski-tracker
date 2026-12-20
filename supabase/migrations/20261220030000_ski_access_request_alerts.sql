-- Tell admins when someone asks for access.
--
-- A new row in ski.access_requests queues one `access_request` alert to every
-- ski admin and owner, by email (their sign-in address) and Telegram if it's
-- connected, through the existing notify sender. Quiet hours apply, like the
-- other alerts. Editing a pending request sends nothing new.
--
-- An access request isn't about a mountain, so ski.alert_events.mountain_id
-- becomes nullable, and ski.claim_due_deliveries() left-joins the mountain
-- and fills in an empty slug and "Ski Tracker" as the name. Plain members
-- stop seeing admin-only alert events. The deployed
-- notify function reads those columns as strings, so it keeps working before
-- and after its own update. Everything here is in `ski`.

alter table ski.alert_events alter column mountain_id drop not null;

-- Admin alerts (health problems, access requests) are for admins' eyes: an
-- access request carries the requester's email and note.
drop policy "Ski members read" on ski.alert_events;
create policy "Ski members read" on ski.alert_events
  for select to authenticated
  using ((select public.has_app_access('ski'))
         and (details ->> 'audience' is distinct from 'admin'
              or (select public.has_app_access('ski', 'admin'))));

create or replace function ski.claim_due_deliveries(p_limit integer default 200)
returns table (
  id            bigint,
  user_id       uuid,
  channel_kind  text,
  target        text,
  unsubscribe_token uuid,
  reason        text,
  total_in      numeric,
  event_kind    text,
  start_date    date,
  end_date      date,
  details       jsonb,
  mountain_slug text,
  mountain_name text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  update ski.alert_deliveries dl
     set status = 'skipped', error = 'more than 12 hours late'
   where dl.status = 'queued' and dl.send_after < now() - interval '12 hours';

  return query
  with picked as (
    select dl.id
      from ski.alert_deliveries dl
     where dl.send_after <= now()
       and (dl.status = 'queued' or (dl.status = 'sending' and dl.claimed_at < now() - interval '10 minutes'))
     order by dl.send_after
     limit p_limit
     for update skip locked
  ),
  marked as (
    update ski.alert_deliveries dl
       set status = 'sending', attempts = dl.attempts + 1, claimed_at = now()
      from picked
     where dl.id = picked.id
    returning dl.*
  )
  select mk.id, mk.user_id, ch.kind,
         case ch.kind when 'email' then u.email::text else ch.target end,
         ch.unsubscribe_token, mk.reason, mk.total_in,
         e.kind, e.start_date, e.end_date, e.details,
         coalesce(mt.slug, ''), coalesce(mt.name, 'Ski Tracker')
    from marked mk
    join ski.alert_channels ch on ch.id = mk.channel_id
    join ski.alert_events e on e.id = mk.event_id
    left join ski.mountains mt on mt.id = e.mountain_id
    join auth.users u on u.id = mk.user_id
   order by mk.user_id, ch.kind, coalesce(mt.name, 'Ski Tracker');
end $$;

-- Queues the admin message for a new access request. Returns how many
-- deliveries it queued.
create function ski.queue_access_request_alert(p_user_id uuid, p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r        ski.access_requests;
  v_today  date := (p_now at time zone 'America/New_York')::date;
  v_lines  text[];
  v_event  bigint;
  v_queued integer;
begin
  select * into r from ski.access_requests where user_id = p_user_id;
  if r.user_id is null or r.status <> 'pending' then
    return 0;
  end if;

  v_lines := array[r.email];
  if r.note is not null then
    v_lines := v_lines || ('"' || r.note || '"');
  end if;
  v_lines := v_lines || 'Approve or decline it on the admin page.'::text;

  insert into ski.alert_events (mountain_id, kind, start_date, end_date, total_in, details, first_detected_at, updated_at)
  values (null, 'access_request', v_today, v_today, 0,
          jsonb_build_object('headline', r.name || ' asked for access to Ski Tracker',
                             'lines', to_jsonb(v_lines),
                             'path', '/admin', 'subject', 'Ski Tracker access request',
                             'audience', 'admin', 'icon', '🙋', 'link_label', 'Open the admin page',
                             'requester_id', r.user_id),
          p_now, p_now)
  returning id into v_event;

  -- Every ski admin and owner. Email goes to their sign-in address even if
  -- snow-alert email is off (the channel row is made switched off, so it
  -- doesn't start snow alerts). Telegram only if it's on.
  insert into ski.alert_channels (user_id, kind, enabled)
  select am.user_id, 'email', false
    from public.app_members am
   where am.app_id = 'ski' and am.role in ('admin', 'owner')
  on conflict (user_id, kind) do nothing;

  with ins as (
    insert into ski.alert_deliveries (event_id, user_id, channel_id, reason, total_in, send_after)
    select v_event, am.user_id, ch.id, 'new', 0,
           ski.alert_send_after(p_now, coalesce(st.quiet_hours, true))
      from public.app_members am
      join ski.alert_channels ch on ch.user_id = am.user_id and (ch.kind = 'email' or ch.enabled)
      left join ski.alert_settings st on st.user_id = am.user_id
     where am.app_id = 'ski' and am.role in ('admin', 'owner')
    returning 1
  )
  select count(*) into v_queued from ins;
  return v_queued;
end $$;

revoke all on function ski.queue_access_request_alert(uuid, timestamptz) from public, anon, authenticated;
grant execute on function ski.queue_access_request_alert(uuid, timestamptz) to service_role;

create function ski.access_requests_alert_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform ski.queue_access_request_alert(new.user_id, now());
  return new;
end $$;

revoke all on function ski.access_requests_alert_trigger() from public, anon, authenticated;

create trigger access_requests_alert
  after insert on ski.access_requests
  for each row execute function ski.access_requests_alert_trigger();
