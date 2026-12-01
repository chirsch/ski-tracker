-- Mountain groups: named sets of mountains the dashboard can filter by, such
-- as a season pass (Ski3, Epic). A mountain can be in any number of groups,
-- so a resort on two passes, or a later "region" group, needs no schema
-- change: add a group row and its member rows.
--
-- Every ski member reads them; admins add, change and remove them. The slug
-- goes in the dashboard URL (`?show=<slug>`), so it can't be one of the
-- built-in views. Everything is in `ski`; nothing in `public` changes.

create table ski.mountain_groups (
  id         bigint generated always as identity primary key,
  slug       text not null unique
             check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and slug not in ('following', 'all')),
  name       text not null check (length(btrim(name)) between 1 and 60),
  kind       text not null default 'pass' check (kind in ('pass', 'region', 'other')),
  sort       integer not null default 0,
  created_at timestamptz not null default now()
);

create table ski.mountain_group_members (
  group_id    bigint not null references ski.mountain_groups (id) on delete cascade,
  mountain_id bigint not null references ski.mountains (id) on delete cascade,
  primary key (group_id, mountain_id)
);

create index mountain_group_members_mountain_id_idx on ski.mountain_group_members (mountain_id);

alter table ski.mountain_groups enable row level security;
alter table ski.mountain_group_members enable row level security;

grant select, insert, update, delete on ski.mountain_groups to authenticated;
grant select, insert, delete on ski.mountain_group_members to authenticated;
grant all on ski.mountain_groups, ski.mountain_group_members to service_role;

create policy "Ski members read" on ski.mountain_groups
  for select to authenticated using ((select public.has_app_access('ski')));
create policy "Ski admins add groups" on ski.mountain_groups
  for insert to authenticated with check ((select public.has_app_access('ski', 'admin')));
create policy "Ski admins change groups" on ski.mountain_groups
  for update to authenticated
  using ((select public.has_app_access('ski', 'admin')))
  with check ((select public.has_app_access('ski', 'admin')));
create policy "Ski admins remove groups" on ski.mountain_groups
  for delete to authenticated using ((select public.has_app_access('ski', 'admin')));

create policy "Ski members read" on ski.mountain_group_members
  for select to authenticated using ((select public.has_app_access('ski')));
create policy "Ski admins add group members" on ski.mountain_group_members
  for insert to authenticated with check ((select public.has_app_access('ski', 'admin')));
create policy "Ski admins remove group members" on ski.mountain_group_members
  for delete to authenticated using ((select public.has_app_access('ski', 'admin')));

-- The two passes the tracked mountains are on today. ORDA's Ski3 pass covers
-- its three areas; the seven Vail Resorts mountains are on the Epic Pass.
insert into ski.mountain_groups (slug, name, kind, sort)
values ('ski3', 'Ski3 Pass', 'pass', 0),
       ('epic', 'Epic Pass', 'pass', 1)
on conflict (slug) do nothing;

insert into ski.mountain_group_members (group_id, mountain_id)
select g.id, m.id
  from (values
    ('ski3', 'belleayre'), ('ski3', 'whiteface'), ('ski3', 'gore'),
    ('epic', 'hunter'), ('epic', 'stowe'), ('epic', 'okemo'), ('epic', 'mount-snow'),
    ('epic', 'attitash'), ('epic', 'wildcat'), ('epic', 'sunapee')
  ) as v (group_slug, mountain_slug)
  join ski.mountain_groups g on g.slug = v.group_slug
  join ski.mountains m on m.slug = v.mountain_slug
on conflict do nothing;
