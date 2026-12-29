"""Arma la copia de notas para el servidor. La lista vive fuera del repo: ~/.hermes-os/nube-notas.json
{carpetas: [...], saltar: "expresión", agentes: [...]}. Lo que no está en la lista no sale; un archivo
que nombre algo de `saltar` o parezca tener una clave, tampoco. Solo imprime cantidades."""
import json, os, re, shutil, subprocess, sys
from pathlib import Path

H, destino = Path.home() / ".hermes-os", Path(sys.argv[1])
boveda = Path(sys.argv[2])
c = json.loads((H / "nube-notas.json").read_text())
saltar = re.compile(c["saltar"], re.I)
clave = re.compile(r"sk-[\w-]{16,}|gh[pousr]_\w{20,}|AKIA[0-9A-Z]{16}|eyJ[\w-]{20,}\.|-----BEGIN|lin_api_|xox[bp]-|AIza[\w-]{30,}|(contraseña|password|clave|api[_ ]?key|token)[\"` ]*[:=] *[\"`]?[\w@#$%-]{8,}", re.I)
TEXTO = {".md", ".txt", ".json", ".canvas", ".base", ".csv", ".html", ".yaml", ".yml"}
van = fuera = otros = 0
for raiz in c["carpetas"]:
    base = boveda / raiz
    for f in [base] if base.is_file() else sorted(p for p in base.rglob("*") if p.is_file() and not p.is_symlink()):
        rel = f.relative_to(boveda)
        if any(x.startswith(".") for x in rel.parts) or f.suffix.lower() not in TEXTO or f.stat().st_size > 2_000_000:
            otros += 1
            continue
        t = f.read_text("utf-8", "replace")
        if saltar.search(str(rel)) or saltar.search(t) or clave.search(t):
            fuera += 1
            continue
        (destino / "notas" / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(f, destino / "notas" / rel)
        van += 1

estado = destino / "estado"
estado.mkdir()
for n in ("SOUL.md", "USER.md"):
    if (H / n).exists():
        (estado / n).write_text("".join(l for l in (H / n).read_text().splitlines(True) if not saltar.search(l) and not clave.search(l)))
nube = json.loads((H / "nube.json").read_text())
repos = nube["repos"]
en_disco = {r["repo"].split("/")[1]: r.get("rama", "") for r in repos}
f = json.loads((H / "frentes.json").read_text())
lista = f if isinstance(f, list) else f["frentes"]
listos = {Path(x).name for x in c["carpetas"] if x.startswith("projects/")}
salen = [{**{k: a[k] for k in ("id", "nombre", "avatar", "instrucciones") if k in a}, "proyectos": [p for p in a["proyectos"] if p in listos],
          "repos": [{"ruta": f"/datos/repos/{n}", "base": r} for n, r in en_disco.items()]} for a in lista if a["id"] in c["agentes"]]
(estado / "frentes.json").write_text(json.dumps(salen if isinstance(f, list) else {"frentes": salen}, ensure_ascii=False, indent=1))
(estado / "nube.json").write_text(json.dumps({"carpeta": "/buzon", "buzon": "", "sesion": "", "repos": repos}))
(destino / "repos").write_text("".join(r["repo"] + "\n" for r in repos))
print(f"van {van} notas, {fuera} quedan fuera por nombrar clientes o claves, {otros} no son texto")
