-- Fingerprint of everything in the shared Supabase project that belongs to
-- Mixtionary or to the shared platform, i.e. everything a Ski Tracker
-- migration must NOT change. One row per object: (kind, name, md5 of its
-- definition). Read-only. Used by dry_run.sh; also safe to run on its own.
--
-- Covered: schemas; tables/views/columns, RLS flags, policies, grants,
-- triggers, functions (+ execute grants), sequences in `public`; triggers on
-- auth.users; storage policies and buckets; default privileges outside `ski`;
-- extensions; publications; pg_cron jobs not named `ski-*`.
select kind, name, md5(def) as hash from (
  select 'schema'::text as kind, n.nspname::text as name, coalesce(n.nspacl::text, '') as def
    from pg_namespace n
   where n.nspname not like 'pg\_%' and n.nspname <> 'information_schema'
  union all
  select 'relation', c.relname,
         c.relkind::text || '|rls=' || c.relrowsecurity::text || '|' || coalesce(c.relacl::text, '') || '|' ||
         coalesce((select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod) ||
                                     case when a.attnotnull then ' not null' else '' end || ' ' ||
                                     coalesce(pg_get_expr(d.adbin, d.adrelid), '') || coalesce(a.attacl::text, ''),
                                     ', ' order by a.attnum)
                     from pg_attribute a
                     left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
                    where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped), '') || '|' ||
         case when c.relkind in ('v', 'm') then pg_get_viewdef(c.oid) else '' end
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
  union all
  select 'constraint', c.conrelid::regclass::text || '.' || c.conname, pg_get_constraintdef(c.oid)
    from pg_constraint c join pg_namespace n on n.oid = c.connamespace
   where n.nspname = 'public'
  union all
  select 'index', i.indexrelid::regclass::text, pg_get_indexdef(i.indexrelid)
    from pg_index i join pg_class c on c.oid = i.indrelid join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
  union all
  select 'policy', p.schemaname || '.' || p.tablename || '.' || p.policyname,
         p.cmd || '|' || p.roles::text || '|' || coalesce(p.qual, '') || '|' || coalesce(p.with_check, '') || '|' || p.permissive
    from pg_policies p
   where p.schemaname in ('public', 'storage')
  union all
  select 'function', p.oid::regprocedure::text, pg_get_functiondef(p.oid) || '|' || coalesce(p.proacl::text, '')
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prokind in ('f', 'p')
  union all
  select 'trigger', t.tgrelid::regclass::text || '.' || t.tgname, pg_get_triggerdef(t.oid) || '|' || t.tgenabled::text
    from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
   where not t.tgisinternal and (n.nspname = 'public' or (n.nspname = 'auth' and c.relname = 'users'))
  union all
  select 'bucket', b.id, b.public::text || '|' || coalesce(b.file_size_limit::text, '') || '|' || coalesce(b.allowed_mime_types::text, '')
    from storage.buckets b
  union all
  select 'default_acl', coalesce(n.nspname, '(global)') || '.' || d.defaclobjtype::text || '.' || d.defaclrole::regrole::text, d.defaclacl::text
    from pg_default_acl d left join pg_namespace n on n.oid = d.defaclnamespace
   where n.nspname is distinct from 'ski'
  union all
  select 'extension', e.extname, e.extversion || '|' || e.extnamespace::regnamespace::text
    from pg_extension e
  union all
  -- pg_cron jobs that aren't Ski Tracker's (`ski-*`), e.g. Mixtionary's nightly
  -- refresh. query_to_xml keeps this valid where pg_cron isn't installed.
  select 'cron_job', x.name, x.def
    from (select (xpath('/row/n/text()', r))[1]::text as name, (xpath('/row/d/text()', r))[1]::text as def
            from unnest(xpath('/table/row',
                   case when to_regclass('cron.job') is not null then
                     query_to_xml($q$select coalesce(jobname, jobid::text) as n,
                                            schedule || '|' || command || '|' || active::text || '|' || username as d
                                       from cron.job where coalesce(jobname, '') not like 'ski-%'$q$, false, false, '')
                   else '<table/>'::xml end)) r) x
  union all
  select 'publication', p.pubname,
         coalesce((select string_agg(pt.schemaname || '.' || pt.tablename, ',' order by 1, 2)
                     from pg_publication_tables pt where pt.pubname = p.pubname), '')
    from pg_publication p
) f
