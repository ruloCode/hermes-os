#!/bin/bash
# Lleva un archivo al servidor pasando por el buzón privado, y lo borra del buzón. Uso: subir.sh archivo /ruta/en/el/servidor
set -euo pipefail
cd "$(dirname "$0")"
buzon=$(terraform output -raw buzon); nombre="copias/$(uuidgen).tgz"
./az-propio.sh storage blob upload --auth-mode login --account-name "$buzon" -c buzon -n "$nombre" -f "$1" --only-show-errors -o none
trap './az-propio.sh storage blob delete --auth-mode login --account-name "$buzon" -c buzon -n "$nombre" --only-show-errors -o none' EXIT
suma=$(shasum -a 256 "$1" | cut -d' ' -f1)
./en.sh <<S | grep -E 'LLEGO|rror|FAILED' 
set -e
t=\$(curl -sf -H Metadata:true 'http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=https%3A%2F%2Fstorage.azure.com%2F' | jq -r .access_token)
install -d -m 700 "\$(dirname '$2')"; umask 077
curl -sf -H @- -H 'x-ms-version: 2023-11-03' 'https://$buzon.blob.core.windows.net/buzon/$nombre' -o '$2' <<<"Authorization: Bearer \$t"
echo '$suma  $2' | sha256sum -c --quiet && echo LLEGO
S
