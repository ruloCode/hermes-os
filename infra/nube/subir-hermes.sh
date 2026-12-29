#!/bin/bash
# Empaca Hermes tal como está en esta carpeta, lo lleva al servidor y lo construye allá (sigue en segundo plano).
set -euo pipefail
cd "$(dirname "$0")"; aqui=$PWD; raiz=$(cd ../.. && pwd)
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
mkdir -p "$t/os/codigo"
# Solo código que git no ignora: nunca .env, .data ni actas.
(cd "$raiz" && git ls-files -coz --exclude-standard package.json pnpm-lock.yaml pnpm-workspace.yaml packages/shared apps/agent apps/web |
  perl -0ne 'chomp; print "$_\0" if -f $_ && !m{^apps/agent/projects/|^apps/web/src/app/(m|estacion|sala|oficina|ruloview|dev)/|^apps/web/public/oficina/|(^|/)\.env(?!\.example)}' | COPYFILE_DISABLE=1 tar c --no-xattrs --null -T -) | tar x -C "$t/os/codigo"
cp hermes/Dockerfile "$t/os/"; cp hermes/hermes-os hermes/hermes-aislar hermes/hermes-os.service "$t/os/"
COPYFILE_DISABLE=1 tar --no-xattrs -czf "$t/os.tgz" -C "$t" os
"$aqui/subir.sh" "$t/os.tgz" /srv/hermes/os.tgz
dueno=$(sed -n 's/^NEXT_PUBLIC_HERMES_OWNER_NAME=//p' "$raiz/.env" | tr -d "\"'" | tr -cd '[:alnum:] áéíóúñÁÉÍÓÚÑ')
./en.sh <<S
set -e
cd /srv/hermes && rm -rf os/codigo && tar xzf os.tgz --no-same-owner && rm os.tgz && cd os
install -m 755 hermes-os hermes-aislar /usr/local/bin/ && install -m 644 hermes-os.service /etc/systemd/system/
[ -s /etc/hermes/os-llave ] || (umask 077; openssl rand -hex 32 > /etc/hermes/os-llave)
printf 'HERMES_OWNER_NAME=%s\n' '$dueno' > /etc/hermes/os.env
install -d -o 1000 -g 1000 -m 700 datos datos/data datos/notas datos/.hermes-os datos/repos; install -d -o 1000 -g 1000 buzon/entra; install -d buzon/sale
systemctl daemon-reload && systemctl enable --quiet hermes-os
cat > construir.sh <<'C'
set -e
cd /srv/hermes/os
docker build --build-arg NEXT_PUBLIC_HERMES_API_KEY="\$(cat /etc/hermes/os-llave)" --build-arg NEXT_PUBLIC_HERMES_OWNER_NAME="\$(sed s/.*=// /etc/hermes/os.env)" -t hermes-os .
systemctl restart hermes-os
echo LISTO
C
systemctl reset-failed construir-os 2>/dev/null || true
systemd-run --quiet --collect --unit=construir-os bash -c 'bash /srv/hermes/os/construir.sh > /srv/hermes/os/construir.log 2>&1 || echo FALLO >> /srv/hermes/os/construir.log'
echo enviado
S
