#!/usr/bin/env bash
# Runs the SQL tests against a throwaway local Postgres database.
# Usage: PGHOST=... PGPORT=... PGUSER=postgres supabase/tests/run_local.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
P="psql -v ON_ERROR_STOP=1 -q"
# pg_net isn't packaged for plain Postgres, so install a stub extension (it
# records requests instead of sending them). Needs write access to the
# server's extension directory, e.g. run once with sudo.
ext_dir="$(pg_config --sharedir)/extension"
if [ ! -f "$ext_dir/pg_net.control" ]; then
  cp supabase/tests/stub_extensions/pg_net* "$ext_dir/" ||
    { echo "Copy supabase/tests/stub_extensions/pg_net* into $ext_dir first" >&2; exit 1; }
fi
$P -c 'drop database if exists shared_access_test' -c 'create database shared_access_test'
$P -d shared_access_test -f supabase/tests/stub_supabase.sql
$P -d shared_access_test -c "insert into auth.users (id,email,email_confirmed_at) values ('00000000-0000-0000-0000-000000000001','owner@example.com',now())"
for f in supabase/migrations/*.sql; do
  $P -d shared_access_test -f "$f"
done
$P -d shared_access_test -tA -f supabase/tests/shared_app_access_test.sql
$P -d shared_access_test -tA -f supabase/tests/ski_schema_test.sql
$P -d shared_access_test -tA -f supabase/tests/ski_ingest_test.sql
$P -d shared_access_test -tA -f supabase/tests/ski_admin_test.sql
$P -d shared_access_test -tA -f supabase/tests/ski_follows_test.sql
$P -d shared_access_test -tA -f supabase/tests/ski_forecast_accuracy_test.sql
$P -d shared_access_test -tA -f supabase/tests/ski_alerts_test.sql
$P -d shared_access_test -tA -f supabase/tests/ski_weather_alerts_test.sql
$P -d shared_access_test -tA -f supabase/tests/ski_days_test.sql
$P -d shared_access_test -tA -f supabase/tests/ski_profiles_test.sql
$P -d shared_access_test -tA -f supabase/tests/ski_trail_follows_test.sql
$P -d shared_access_test -tA -f supabase/tests/ski_webcams_test.sql
$P -d shared_access_test -tA -f supabase/tests/ski_health_test.sql
$P -d shared_access_test -tA -f supabase/tests/ski_mountain_groups_test.sql
$P -d shared_access_test -tA -f supabase/tests/ski_access_requests_test.sql
$P -d shared_access_test -tA -f supabase/tests/ski_social_test.sql
$P -d shared_access_test -tA -f supabase/tests/ski_access_request_alerts_test.sql
$P -d shared_access_test -tA -f supabase/tests/ski_digest_test.sql
