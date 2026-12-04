#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL must point to the ephemeral PostgreSQL service}"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f test/db/bootstrap.sql

mapfile -t migrations < <(find supabase/migrations -maxdepth 1 -type f -name '20261202*.sql' -print | sort)
if [[ ${#migrations[@]} -eq 0 ]]; then
  echo "No 20261202 migrations found."
  exit 1
fi

for migration in "${migrations[@]}"; do
  echo "::group::Applying ${migration}"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$migration"
  echo "::endgroup::"
done

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f test/db/assertions.sql
echo "Migration integration checks passed."
