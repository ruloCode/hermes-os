#!/bin/bash
# Lleva las notas permitidas y la configuración de los agentes al servidor. Se puede repetir:
# allá hay historial, y lo que Hermes escribió en la nube no se pierde. --ver solo cuenta.
set -euo pipefail
cd "$(dirname "$0")"
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
vault=$(sed -n 's/^VAULT_PATH=//p' ../../.env | tr -d "\"'"); mkdir "$t/paquete"
python3 notas.py "$t/paquete" "${vault/#\~/$HOME}"
[ "${1:-}" = --ver ] && exit
cp juntar-notas.sh "$t/paquete/"
COPYFILE_DISABLE=1 tar --no-xattrs -czf "$t/notas.tgz" -C "$t/paquete" .
./subir.sh "$t/notas.tgz" /srv/hermes/os/notas.tgz
./en.sh <<'S'
set -e
cd /srv/hermes/os && rm -rf entrante && mkdir entrante && tar xzf notas.tgz --no-same-owner -C entrante && rm notas.tgz && chown -R 1000:1000 entrante
docker run --rm --network hermes --user 1000:1000 --cap-drop ALL -v /srv/hermes/os/datos:/datos -v /srv/hermes/os/entrante:/entrante hermes-os bash /entrante/juntar-notas.sh
rm -rf entrante
S
