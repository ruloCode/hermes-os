#!/bin/bash
# Guarda en Key Vault la clave que entrega `claude setup-token`. No la muestra ni la deja en el historial.
set -euo pipefail
trap 'echo "NO se guardó la clave. Copia el error de arriba (sin la clave)." >&2' ERR
cd "$(dirname "$0")"
boveda=$(terraform output -raw boveda)
read -rsp "Pega la clave de claude setup-token y Enter: " clave; echo
# Si la terminal la partió en varias líneas, junta el resto.
while IFS= read -rs -t 1 resto; do clave+=$resto; done
clave=$(printf %s "$clave" | tr -d '[:space:]')
[[ $clave == sk-ant-oat* ]] || { echo "Eso no parece la clave de setup-token (empieza por sk-ant-oat)."; exit 1; }
tmp=$(mktemp); trap 'rm -f "$tmp"' EXIT; printf %s "$clave" > "$tmp"
./az-propio.sh keyvault secret set --vault-name "$boveda" --name "${NOMBRE:-claude-oauth}" --file "$tmp" --query name -o tsv
echo "LISTO: la clave quedó guardada en Azure (${#clave} caracteres)."
