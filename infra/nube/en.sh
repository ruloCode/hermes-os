#!/bin/bash
# Corre en el servidor el script que llega por la entrada: ./en.sh <<< 'docker ps'
set -euo pipefail
cd "$(dirname "$0")"
tmp=$(mktemp); trap 'rm -f "$tmp"' EXIT; { echo '#!/bin/bash'; cat; } > "$tmp"
./az-propio.sh vm run-command invoke -g rg-hermes-prueba -n vm-hermes --command-id RunShellScript \
  --scripts @"$tmp" --query 'value[0].message' -o tsv
