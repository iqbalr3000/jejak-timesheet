#!/bin/sh
set -eu

cd "$(dirname "$0")/.."

file="${1:-}"

if [ -z "$file" ] || [ ! -f "$file" ]; then
  echo "Usage: pnpm restore backups/<file>.dump"
  exit 1
fi

# Without </dev/null, docker compose exec reads the answer meant for the prompt below.
run_sql() {
  database="$1"
  shift
  docker compose exec -T postgres psql -U jejak -d "$database" -qtA -v ON_ERROR_STOP=1 "$@" < /dev/null
}

drop_restored_copy() {
  run_sql postgres -c "drop database if exists jejak_restore with (force)" 2> /dev/null
}

count_entries() {
  run_sql "$1" -c "select count(*) from entries" 2> /dev/null || echo "unknown"
}

app_is_healthy() {
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
    if docker compose exec -T app node healthcheck.mjs 2> /dev/null; then
      return 0
    fi

    sleep 1
  done

  return 1
}

remove_old_data='docker compose exec postgres psql -U jejak -d postgres -c "drop database jejak_replaced"'

if [ -n "$(run_sql postgres -c "select 1 from pg_database where datname = 'jejak_replaced'")" ]; then
  echo "The data replaced by an earlier restore is still kept. If you don't need it, remove it and try again:"
  echo "  $remove_old_data"
  exit 1
fi

drop_restored_copy
run_sql postgres -c "create database jejak_restore"

if ! docker compose exec -T postgres pg_restore -U jejak -d jejak_restore --no-owner --exit-on-error < "$file"; then
  drop_restored_copy
  echo "The backup could not be read. Your current data is unchanged."
  exit 1
fi

if [ "$(run_sql jejak_restore -c "select to_regclass('public.users') is not null and to_regclass('public.entries') is not null")" != "t" ]; then
  drop_restored_copy
  echo "This is not a Jejak backup. Your current data is unchanged."
  exit 1
fi

echo "Entries now: $(count_entries jejak). Entries in the backup: $(count_entries jejak_restore)."
printf "Replace all Jejak data with %s? Type y to continue: " "$file"
read -r answer || answer=""

if [ "$answer" != "y" ]; then
  drop_restored_copy
  echo "Restore cancelled."
  exit 1
fi

app_was_running="$(docker compose ps --status running --status restarting -q app)"

start_app_again() {
  if [ -n "$app_was_running" ]; then
    docker compose start app
  fi
}

trap start_app_again EXIT
trap 'exit 1' INT TERM
docker compose stop app

run_sql postgres --single-transaction \
  -c "select pg_terminate_backend(pid) from pg_stat_activity where datname in ('jejak', 'jejak_restore')" \
  -c "alter database jejak rename to jejak_replaced" \
  -c "alter database jejak_restore rename to jejak" > /dev/null

trap - EXIT
start_app_again

if [ -n "$app_was_running" ] && ! app_is_healthy; then
  echo "The app doesn't start with this backup, which may come from a newer version."
  echo "Your previous data is safe. To go back to it:"
  echo "  docker compose stop app"
  echo "  docker compose exec postgres psql -U jejak -d postgres -c \"drop database jejak with (force)\" -c \"alter database jejak_replaced rename to jejak\""
  echo "  docker compose start app"
  exit 1
fi

echo "Restore done. The replaced data is kept until you remove it:"
echo "  $remove_old_data"
