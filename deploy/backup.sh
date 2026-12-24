#!/bin/sh
# Runs inside the backup container: a copy of the database every night, the last 14 kept.
set -u
mkdir -p /backups
while true; do
  now=$(date +%H)
  if [ "$now" = "02" ] || [ ! -f /backups/.first ]; then
    f="/backups/eschool-$(date +%Y%m%d-%H%M).dump"
    if pg_dump -h db -U eschool -d eschool -Fc -f "$f.part"; then
      mv "$f.part" "$f"
      touch /backups/.first
      echo "backup saved: $f"
      ls -1t /backups/eschool-*.dump 2>/dev/null | tail -n +15 | xargs -r rm -f
    else
      rm -f "$f.part"
      echo "backup FAILED at $(date)"
    fi
    sleep 3600
  fi
  sleep 600
done
