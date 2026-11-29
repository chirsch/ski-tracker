-- Webcams per mountain (T23): links to the resort's own webcam pages.
--
-- Every ski member reads them; admins add, edit, reorder and remove them from
-- /admin. image_url is for a still image the resort clearly allows others to
-- embed. It stays null for the ORDA mountains: their cams are HDRelay players
-- on the resort's pages and the sites publish no terms that allow embedding,
-- so the app only links out. Everything is in `ski`; nothing in `public`
-- changes.

create table ski.mountain_webcams (
  id          bigint generated always as identity primary key,
  mountain_id bigint not null references ski.mountains (id) on delete cascade,
  label       text not null check (length(btrim(label)) between 1 and 80),
  page_url    text not null check (page_url ~ '^https?://[^\s]+$'),
  image_url   text check (image_url ~ '^https://[^\s]+$'),
  sort        integer not null default 0,
  created_at  timestamptz not null default now()
);

create index mountain_webcams_mountain_sort_idx on ski.mountain_webcams (mountain_id, sort, id);

alter table ski.mountain_webcams enable row level security;

grant select, insert, update, delete on ski.mountain_webcams to authenticated;
grant all on ski.mountain_webcams to service_role;

create policy "Ski members read" on ski.mountain_webcams
  for select to authenticated using ((select public.has_app_access('ski')));
create policy "Ski admins add webcams" on ski.mountain_webcams
  for insert to authenticated with check ((select public.has_app_access('ski', 'admin')));
create policy "Ski admins change webcams" on ski.mountain_webcams
  for update to authenticated
  using ((select public.has_app_access('ski', 'admin')))
  with check ((select public.has_app_access('ski', 'admin')));
create policy "Ski admins remove webcams" on ski.mountain_webcams
  for delete to authenticated using ((select public.has_app_access('ski', 'admin')));

-- The webcams the three ORDA sites list (checked in a browser on 2026-11-29).
-- Whiteface shows all three cams on one page, so they share its URL.
insert into ski.mountain_webcams (mountain_id, label, page_url, sort)
select m.id, v.label, v.page_url, v.sort
  from (values
    ('whiteface', 'Summit',          'https://whiteface.com/mountain/webcams/',        0),
    ('whiteface', 'Legacy Lodge',    'https://whiteface.com/mountain/webcams/',        1),
    ('whiteface', 'Bear Den',        'https://whiteface.com/mountain/webcams/',        2),
    ('belleayre', 'Discovery Lodge', 'https://www.belleayre.com/mountain/web-cams/',   0),
    ('gore',      'Base area',       'https://goremountain.com/the-mountain/webcam/', 0)
  ) as v (slug, label, page_url, sort)
  join ski.mountains m on m.slug = v.slug;
