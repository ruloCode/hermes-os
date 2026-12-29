#!/bin/bash
# Instala Tailscale en el servidor desde su repositorio oficial. No abre puertos ni entra a ninguna cuenta:
# el enlace para autorizarlo aparece en la vista Nube.
set -euo pipefail
cd "$(dirname "$0")"
./en.sh <<'S'
set -e
if [ ! -x /usr/bin/tailscale ]; then
  curl -fsSL https://pkgs.tailscale.com/stable/ubuntu/noble.noarmor.gpg -o /usr/share/keyrings/tailscale-archive-keyring.gpg
  curl -fsSL https://pkgs.tailscale.com/stable/ubuntu/noble.tailscale-keyring.list -o /etc/apt/sources.list.d/tailscale.list
  apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq tailscale >/dev/null
fi
cat /etc/apt/sources.list.d/tailscale.list | grep -v '^#'
systemctl enable --now tailscaled; tailscale version | head -1; tailscale status --json | jq -r .BackendState
S
