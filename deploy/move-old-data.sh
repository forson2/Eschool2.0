#!/usr/bin/env bash
# Copies the old site's users.db into the new database (every table, same ids, passwords keep working):
#   bash deploy/move-old-data.sh /path/to/users.db           # dry run: shows what would be copied
#   bash deploy/move-old-data.sh /path/to/users.db --apply   # really copies
# Do it once, on the new empty site, BEFORE people start signing up there (tables that already have rows are skipped).
set -euo pipefail
cd "$(dirname "$0")/.."
db="${1:-}"
if [ -z "$db" ] || [ ! -f "$db" ]; then echo "Usage: bash deploy/move-old-data.sh /path/to/users.db [--apply]"; exit 1; fi
DC="docker compose -f deploy/docker-compose.prod.yml --env-file .env.production"
$DC cp "$db" api:/tmp/users.db
$DC exec -T api python -m scripts.migrate_from_sqlite /tmp/users.db ${2:-}
$DC exec -T -u root api rm -f /tmp/users.db
echo "The copy of users.db inside the server was removed. Delete $db from the server too when you are done."
