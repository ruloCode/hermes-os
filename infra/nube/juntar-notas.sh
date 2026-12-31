#!/bin/bash
# Corre en el servidor, dentro de un contenedor: junta las notas que llegan con las de la nube.
set -euo pipefail
export GIT_DIR=/datos/notas.git GIT_WORK_TREE=/datos/notas GIT_AUTHOR_NAME=Hermes GIT_AUTHOR_EMAIL=hermes@localhost GIT_COMMITTER_NAME=Hermes GIT_COMMITTER_EMAIL=hermes@localhost
cd /datos/notas
[ -d "$GIT_DIR" ] || { git init -q -b nube; git commit -q --allow-empty -m "inicio"; git branch mac; }
git add -A; git diff --cached --quiet || git commit -qm "lo que cambió en la nube"
export_tree() { GIT_WORK_TREE=/entrante/notas GIT_INDEX_FILE=/tmp/indice git -C /entrante/notas add -A && GIT_INDEX_FILE=/tmp/indice git write-tree; }
arbol=$(export_tree)
if [ "$arbol" != "$(git rev-parse 'mac^{tree}')" ]; then
  git update-ref refs/heads/mac "$(git commit-tree "$arbol" -p mac -m "copia de la Mac")"
  git merge -q -X ours -m "junta la copia de la Mac" mac
fi
mkdir -p /datos/.hermes-os /datos/repos; cp /entrante/estado/* /datos/.hermes-os/
unset GIT_DIR GIT_WORK_TREE
while read -r r; do d=/datos/repos/${r#*/}; [ -d "$d" ] || GIT_TERMINAL_PROMPT=0 git clone -q "https://github.com/$r.git" "$d" || echo "sin copia para leer: $r (privado)"; done < /entrante/repos
echo "notas en la nube: $(find /datos/notas -type f | wc -l)"; ls /datos/repos
