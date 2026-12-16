#!/bin/sh
set -eu

cd "$(dirname "$0")/.."

mkdir -p backups
file="backups/jejak-$(date +%Y-%m-%d-%H%M).dump"

docker compose exec -T postgres pg_dump -U jejak -d jejak -Fc > "$file.partial"
mv "$file.partial" "$file"

echo "Backup written: $file ($(du -h "$file" | cut -f1))"
