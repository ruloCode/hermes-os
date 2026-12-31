#!/bin/bash
# Copia el ejecutor de tareas al servidor y construye su imagen (sigue en segundo plano).
set -euo pipefail
cd "$(dirname "$0")"
repos=$(python3 -c 'import json,os;print(" ".join(r["repo"] for r in json.load(open(os.path.expanduser("~/.hermes-os/nube.json")))["repos"]))')
comprobar=$(python3 -c 'import json,os;print(json.dumps({r["repo"]:r["comprobar"] for r in json.load(open(os.path.expanduser("~/.hermes-os/nube.json")))["repos"] if r.get("comprobar")}))' | base64 | tr -d '\n')
paquete=$(COPYFILE_DISABLE=1 tar cz tarea | base64 | tr -d '\n'); boveda=$(terraform output -raw boveda); buzon=$(terraform output -raw buzon)
./en.sh <<S
set -e
cd /srv/hermes && echo '$paquete' | base64 -d | tar xz --no-same-owner
install -d /etc/hermes && echo '$boveda' > /etc/hermes/boveda
printf '%s\n' $repos > /etc/hermes/repos
echo '$buzon' > /etc/hermes/buzon
echo '$comprobar' | base64 -d > /etc/hermes/comprobar.json
install -m 755 tarea/hermes-tarea /usr/local/bin/hermes-tarea
install -m 755 tarea/hermes-github /usr/local/bin/hermes-github
install -m 755 tarea/hermes-nube.py /usr/local/bin/hermes-nube
install -m 644 tarea/hermes-nube.service /etc/systemd/system/hermes-nube.service
systemctl daemon-reload && systemctl enable --quiet hermes-nube && systemctl restart hermes-nube
systemd-run --quiet --collect --unit=construir-tarea bash -c 'docker build -t hermes-tarea /srv/hermes/tarea > /srv/hermes/construir.log 2>&1'
echo enviado
S
