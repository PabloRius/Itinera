#!/usr/bin/env bash
# Prueba la migración y el aislamiento entre usuarios (RLS) en un Postgres desechable.
# Uso: supabase/tests/run.sh   (necesita initdb/pg_ctl/psql de PostgreSQL 15+ en el PATH)
set -euo pipefail
DIR=$(mktemp -d)
trap 'pg_ctl -D "$DIR/data" stop >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
initdb -D "$DIR/data" -A trust >/dev/null
pg_ctl -D "$DIR/data" -o "-p 5499 -k $DIR" -l "$DIR/log" start >/dev/null
sleep 2
P="psql -h $DIR -p 5499 -d postgres -q"
HERE=$(dirname "$0")
$P -f "$HERE/00_supabase_stub.sql"
$P -v ON_ERROR_STOP=1 -f "$HERE/../migrations/20261210000000_init.sql"
$P -f "$HERE/10_rls.sql"
$P -v ON_ERROR_STOP=1 -f "$HERE/../migrations/20261211000000_trip_photos.sql"
$P -f "$HERE/20_trip_photos.sql"
$P -v ON_ERROR_STOP=1 -f "$HERE/../migrations/20261212000000_manual_dates.sql"
$P -f "$HERE/30_manual_dates.sql"
$P -v ON_ERROR_STOP=1 -f "$HERE/../migrations/20261213000000_wishes_places_thumbs.sql"
$P -f "$HERE/40_wishes_places_thumbs.sql"
$P -v ON_ERROR_STOP=1 -f "$HERE/../migrations/20261214000000_ping.sql"
$P -f "$HERE/50_ping.sql"
$P -v ON_ERROR_STOP=1 -f "$HERE/../migrations/20261215000000_shared_trips.sql"
$P -f "$HERE/60_shared_trips.sql"
$P -v ON_ERROR_STOP=1 -f "$HERE/../migrations/20261216000000_trip_invites.sql"
$P -f "$HERE/70_trip_invites.sql"
