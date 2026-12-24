#!/usr/bin/env bash
# Puts a backup back:  bash deploy/restore.sh backups/eschool-YYYYMMDD-HHMM.dump
# Everything written after that backup is lost, so the site is stopped first and a fresh copy is taken.
set -euo pipefail
cd "$(dirname "$0")/.."
f="${1:-}"
if [ -z "$f" ] || [ ! -f "$f" ]; then echo "Usage: bash deploy/restore.sh backups/<file>.dump"; ls -1t backups/*.dump 2>/dev/null | head; exit 1; fi
DC="docker compose -f deploy/docker-compose.prod.yml --env-file .env.production"
read -r -p "Replace the live database with $f? Type YES: " ok
[ "$ok" = "YES" ] || { echo "Nothing changed."; exit 1; }
$DC stop web api
safety="backups/before-restore-$(date +%Y%m%d-%H%M).dump"
$DC exec -T db pg_dump -U eschool -d eschool -Fc > "$safety"
echo "safety copy: $safety"
$DC exec -T db pg_restore -U eschool -d eschool --clean --if-exists --no-owner < "$f"
$DC start api web
echo "Restored $f"
