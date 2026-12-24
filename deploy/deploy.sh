#!/usr/bin/env bash
# On the server, in the project folder:  bash deploy/deploy.sh
# Builds and starts (or updates) everything. The database, uploads, recordings and certificates are kept.
set -euo pipefail
cd "$(dirname "$0")/.."
ENV=.env.production
if [ ! -f "$ENV" ]; then echo "Missing $ENV: copy deploy/env.production.example to $ENV and fill it in."; exit 1; fi
# a file saved on Windows (Notepad) has \r at each line end: Docker would read it into every value
sed -i 's/\r$//' "$ENV"

# the required settings, and a few easy mistakes
get() { { grep -E "^$1=" "$ENV" || true; } | tail -n1 | cut -d= -f2- | tr -d '\r' ; }
for k in DOMAIN ACME_EMAIL POSTGRES_PASSWORD JWT_SECRET; do
  if [ -z "$(get $k)" ]; then echo "Please set $k in $ENV"; exit 1; fi
done
case "$(get DOMAIN)" in http*|*/*|www.*) echo "DOMAIN must be just the name, like eschool.co.ke (no https://, no www, no /)"; exit 1;; esac
if [ "$(get JWT_SECRET | wc -c)" -lt 33 ]; then echo "JWT_SECRET is too short: use at least 32 random characters"; exit 1; fi
if ! [[ "$(get POSTGRES_PASSWORD)" =~ ^[A-Za-z0-9]+$ ]]; then echo "POSTGRES_PASSWORD: use letters and digits only"; exit 1; fi
chmod 600 "$ENV"
mkdir -p backups

COMPOSE_PROFILES="$(get COMPOSE_PROFILES)"
export COMPOSE_PROFILES
DC="docker compose -f deploy/docker-compose.prod.yml --env-file $ENV"
echo "== building and starting (the first time takes several minutes)"
$DC up -d --build --remove-orphans
echo "== waiting for the API"
for _ in $(seq 1 60); do
  if [ "$($DC ps --format '{{.Health}}' api 2>/dev/null)" = "healthy" ]; then break; fi
  sleep 5
done
$DC ps
docker image prune -f >/dev/null 2>&1 || true
D="$(get DOMAIN)"
echo
echo "Done. Website: https://$D   App API: https://api.$D"
echo "(The very first start can take a minute more while the https certificates are issued.)"
