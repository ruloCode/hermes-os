#!/bin/bash
# Instala el respaldo diario en el servidor, hace uno ahora y comprueba que se puede restaurar.
set -euo pipefail
cd "$(dirname "$0")"
p=$(COPYFILE_DISABLE=1 tar cz --no-xattrs hermes/hermes-respaldo hermes/hermes-respaldo.service hermes/hermes-respaldo.timer tarea/hermes-nube.py | base64 | tr -d '\n')
./en.sh <<S
set -e
t=\$(mktemp -d); echo '$p' | base64 -d | tar xz --no-same-owner -C \$t
install -m 755 \$t/hermes/hermes-respaldo /usr/local/bin/ && install -m 644 \$t/hermes/hermes-respaldo.{service,timer} /etc/systemd/system/
install -m 755 \$t/tarea/hermes-nube.py /usr/local/bin/hermes-nube; rm -rf \$t
systemctl daemon-reload && systemctl enable --quiet --now hermes-respaldo.timer
systemctl start hermes-respaldo || true
journalctl -u hermes-respaldo -n 12 --no-pager -o cat
systemctl restart hermes-nube; systemctl list-timers hermes-respaldo.timer --no-pager | sed -n 2p
S
