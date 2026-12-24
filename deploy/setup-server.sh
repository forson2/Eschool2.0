#!/usr/bin/env bash
# First time only, on a new Ubuntu 22.04 or 24.04 server, as root:  bash deploy/setup-server.sh
# Installs Docker, opens only the ports Eschool needs, adds swap (building the website needs memory) and turns on
# automatic security updates. Safe to run again.
set -euo pipefail
if [ "$(id -u)" != "0" ]; then echo "Run this as root (or with sudo)."; exit 1; fi

echo "== updating the system"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get upgrade -y
apt-get install -y ca-certificates curl gnupg ufw unattended-upgrades

echo "== installing Docker (from Docker's own package source)"
if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker

echo "== firewall: SSH, web (80, 443) and the calls relay (3478, 49160-49200)"
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw allow 3478
ufw allow 49160:49200/udp
ufw --force enable

echo "== swap (2 GB), so building the website doesn't run out of memory"
if ! grep -q /swapfile /proc/swaps; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "== automatic security updates"
dpkg-reconfigure -f noninteractive unattended-upgrades

timedatectl set-timezone Africa/Nairobi || true
echo
echo "Server ready. Next: put .env.production in the project folder and run:  bash deploy/deploy.sh"
