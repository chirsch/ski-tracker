-- Minimal stand-in for Supabase's auth schema and roles, plus the Mixtionary
-- tables that delete_account() touches. Used only by the local test runner.
create schema if not exists extensions;
create schema if not exists auth;
create schema if not exists storage;
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
grant usage on schema public, auth, extensions to anon, authenticated;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant select on auth.users to authenticated; -- only for test visibility checks
create table storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);

create table public.profiles (id uuid primary key references auth.users(id) on delete cascade, display_name text);
create table public.drinks (id serial primary key, created_by uuid references auth.users(id) on update cascade on delete set default, visibility text);
create table public.search_logs (id serial primary key, user_id uuid);
create table public.pantry_items (id serial primary key, user_id uuid references auth.users(id) on delete cascade);
create table public.tool_lists (id serial primary key, created_by uuid references auth.users(id) on delete set null);
create table public.drink_makes (id serial primary key, user_id uuid references public.profiles(id) on delete cascade);
grant select, insert, update, delete on all tables in schema public to authenticated;

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin insert into public.profiles (id) values (new.id) on conflict (id) do nothing; return new; end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
create function public.delete_account() returns void language plpgsql security definer set search_path to 'public' as $$ begin delete from auth.users where id = auth.uid(); end $$;
revoke all on function public.delete_account() from public; grant execute on function public.delete_account() to authenticated;

-- pg_cron and Vault, which are already on in the live project.
create schema if not exists cron;
create table cron.job (jobid bigserial primary key, jobname text unique, schedule text not null, command text not null, active boolean default true, username text not null default current_user);
create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (job_name, schedule, command)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command
  returning jobid
$$;
create schema if not exists vault;
create table vault.decrypted_secrets (name text primary key, decrypted_secret text);
create view vault.secrets as select name from vault.decrypted_secrets;
create function vault.create_secret(new_secret text, new_name text) returns text language sql as $$
  insert into vault.decrypted_secrets values (new_name, new_secret) returning new_name
$$;
