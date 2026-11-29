#!/usr/bin/env bash
# Builds one SQL script that, in a single transaction that is always rolled
# back, fingerprints everything outside the `ski` schema, applies the given
# migrations, fingerprints again, and returns only what changed.
#
#   supabase/guard/dry_run.sh supabase/migrations/2026...sql [...] > /tmp/dry_run.sql
#
# Run the output against the live project (Supabase MCP execute_sql, or the
# SQL editor). It writes nothing: the final ROLLBACK undoes the migration.
# Expected result for a ski-only migration: zero rows, except an added `schema
# ski` row and the app's own `bucket` rows. Anything else touches Mixtionary.
set -euo pipefail
cd "$(dirname "$0")/../.."
fp=$(cat supabase/guard/fingerprint.sql)
echo "begin;"
echo "create temp table _fp_before on commit drop as $fp;"
for f in "$@"; do
  echo "-- >>> $f"
  cat "$f"
  echo
done
echo "create temp table _fp_after on commit drop as $fp;"
cat <<'SQL'
select coalesce(a.kind, b.kind) as kind, coalesce(a.name, b.name) as name,
       case when b.hash is null then 'added' when a.hash is null then 'removed' else 'changed' end as change
  from _fp_after a full join _fp_before b on a.kind = b.kind and a.name = b.name
 where a.hash is distinct from b.hash
 order by 1, 2;
rollback;
SQL
