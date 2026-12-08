#!/bin/sh
# Refresh schema.sql and seed.sql from the database.
# Settings come from .env (copy .env.example). Restore into an empty database:
#   psql <db> < schema.sql && psql <db> < seed.sql
set -e
cd "$(dirname "$0")"
[ -f .env ] && . ./.env
: "${PG_CONTAINER:?set PG_CONTAINER in .env}"
: "${PGUSER:?set PGUSER in .env}"
: "${PGPASSWORD:?set PGPASSWORD in .env}"
: "${PGDATABASE:?set PGDATABASE in .env}"
dump() { docker exec -e PGPASSWORD="$PGPASSWORD" "$PG_CONTAINER" pg_dump --no-owner -h localhost -U "$PGUSER" "$@" "$PGDATABASE"; }
dump --schema-only > schema.sql
dump --data-only --column-inserts > seed.sql
echo "Backed up $(grep -c '^INSERT' seed.sql) rows to seed.sql"
