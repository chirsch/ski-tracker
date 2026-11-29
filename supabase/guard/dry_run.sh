#!/usr/bin/env bash
# Builds one SQL script that, in a single transaction that is always rolled
# back, fingerprints everything outside the `ski` schema, applies the given
# migrations, fingerprints again, and returns only what changed.
#
#   supabase/guard/dry_run.sh supabase/migrations/2026...sql [...] > /tmp/dry_run.sql
#
# Run the output against the live project (Supabase MCP execute_sql, or the
# SQL editor). It writes nothing: the final ROLLBACK undoes the migration.
# It always ends in an error whose message lists the changes. For a ski-only
# migration that is `schema ski added` plus the app's own `bucket` rows.
# Anything else touches Mixtionary.
set -euo pipefail
cd "$(dirname "$0")/../.."
fp=$(cat supabase/guard/fingerprint.sql)
echo "begin;"
echo "create temp table _fp_before as $fp;"
for f in "$@"; do
  echo "-- >>> $f"
  cat "$f"
  echo
done
echo "create temp table _fp_after as $fp;"
# The result is raised as an error so the transaction can never commit, even
# when the client (e.g. Supabase MCP execute_sql) wraps or ignores BEGIN/ROLLBACK.
cat <<'SQL'
do $$
declare v text; n_before int; n_after int;
begin
  select count(*) into n_before from _fp_before;
  select count(*) into n_after from _fp_after;
  select coalesce(string_agg(coalesce(a.kind, b.kind) || ' ' || coalesce(a.name, b.name) || ' ' ||
         case when b.hash is null then 'added' when a.hash is null then 'removed' else 'changed' end,
         '; ' order by 1), '(none)')
    into v
    from _fp_after a full join _fp_before b on a.kind = b.kind and a.name = b.name
   where a.hash is distinct from b.hash;
  raise exception 'DRY RUN (rolled back). objects before=% after=%. Changes outside ski: %', n_before, n_after, v;
end $$;
rollback;
SQL
