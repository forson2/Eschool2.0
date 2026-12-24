#!/usr/bin/env bash
# Makes an existing account an Eschool admin:  bash deploy/make-admin.sh you@example.com
# (sign up on the website first, then run this, then sign in again)
set -euo pipefail
cd "$(dirname "$0")/.."
email="${1:-}"
if [ -z "$email" ]; then echo "Usage: bash deploy/make-admin.sh you@example.com"; exit 1; fi
DC="docker compose -f deploy/docker-compose.prod.yml --env-file .env.production"
n=$($DC exec -T db psql -U eschool -d eschool -qtAc "UPDATE users SET role = 'admin' WHERE lower(email) = lower('$(printf %s "$email" | sed "s/'/''/g")') RETURNING id" | grep -c . || true)
if [ "$n" -ge 1 ]; then echo "$email is now an admin. Sign out and in again."; else echo "No account with $email. Sign up first."; exit 1; fi
