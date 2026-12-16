#!/bin/sh
set -eu

cd "$(dirname "$0")/.."

file="${1:-}"

if [ -z "$file" ] || [ ! -f "$file" ]; then
  echo "Usage: pnpm restore backups/<file>.dump"
  exit 1
fi

printf "Replace all Jejak data with %s? Type y to continue: " "$file"
read -r answer

if [ "$answer" != "y" ]; then
  echo "Restore cancelled."
  exit 1
fi

docker compose exec -T postgres pg_restore -U jejak -d jejak --clean --if-exists --no-owner < "$file"

echo "Restore done."
