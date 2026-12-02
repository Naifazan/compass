#!/bin/sh
set -e

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "[startup] Applying database schema and seed data..."
  ./node_modules/.bin/tsx scripts/migrate.ts
fi

echo "[startup] Starting GrantCompass on port ${PORT:-3000}"
exec ./node_modules/.bin/tsx server.ts
