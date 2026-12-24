#!/usr/bin/env bash
# Run the database checks against a throwaway Postgres 16 with pg_trgm.
# Usage: PGURL=postgres://postgres@localhost:5432/postgres supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
PGURL="${PGURL:-postgres://postgres@localhost:5432/postgres}"
psql "$PGURL" -v ON_ERROR_STOP=1 -q -c 'DROP DATABASE IF EXISTS pharmasearch_test' -c 'CREATE DATABASE pharmasearch_test'
DB="${PGURL%/*}/pharmasearch_test"
run() { echo "== $1"; psql "$DB" -v ON_ERROR_STOP=1 -q -o /dev/null -f "$1"; }
run supabase/tests/00_mock_supabase.sql
run supabase_schema.sql
run buyer_features.sql
run supabase/tests/10_seed.sql
for f in supabase/migrations/*.sql; do run "$f"; run "$f"; done  # twice: must be safe to re-run
run supabase/tests/20_checks.sql
echo "All database checks passed."
