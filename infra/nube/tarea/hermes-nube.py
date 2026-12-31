#!/usr/bin/env python3
"""Buzón de Hermes: toma pedidos, corre hasta MAX_A_LA_VEZ con hermes-tarea y publica el avance.

Solo sale a internet. Blobs: pedidos/<id>.json (entra), detener/<id> y entregar/<id> (entran),
tareas/<id>.json (sale), latido.json (sale) y charlas/<lado>/<agente>.json (los dos). El Hermes de este mismo servidor usa
una carpeta: escribe en LOCAL/entra y lee LOCAL/sale, que solo este servicio escribe.
"""
import json, os, re, stat, subprocess, threading, time, urllib.error, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

BASE = f"https://{Path('/etc/hermes/buzon').read_text().strip()}.blob.core.windows.net/buzon"
TAREAS = Path("/srv/hermes/tareas")
LOCAL = Path("/srv/hermes/os/buzon")
ID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
MAX_PARCHE = 400_000
MAX_A_LA_VEZ = int(os.environ.get("HERMES_TAREAS_A_LA_VEZ", "3"))
_corriendo = {}  # id → hilo
_detenidas = set()
_hilos = set()  # tareas con una vuelta corriendo: dos a la vez se pisarían
_token = {"valor": "", "hasta": 0.0}


def token():
    if time.time() > _token["hasta"] - 300:
        r = urllib.request.Request(
            "http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=https%3A%2F%2Fstorage.azure.com%2F",
            headers={"Metadata": "true"})
        d = json.load(urllib.request.urlopen(r, timeout=10))
        _token.update(valor=d["access_token"], hasta=float(d["expires_on"]))
    return _token["valor"]


def pedir(metodo, ruta, cuerpo=None):
    h = {"Authorization": f"Bearer {token()}", "x-ms-version": "2023-11-03"}
    if metodo == "PUT":
        h |= {"x-ms-blob-type": "BlockBlob", "Content-Type": "application/json"}
    r = urllib.request.Request(f"{BASE}{ruta}", data=cuerpo, method=metodo, headers=h)
    return urllib.request.urlopen(r, timeout=20).read()


def listar(prefijo):
    x = ET.fromstring(pedir("GET", f"?restype=container&comp=list&prefix={urllib.parse.quote(prefijo)}").decode("utf-8-sig"))
    return sorted(((b.findtext("Properties/Creation-Time") or "", b.findtext("Name")) for b in x.iter("Blob")),
                  key=lambda p: datetime.strptime(p[0], "%a, %d %b %Y %H:%M:%S %Z") if p[0] else datetime.min)


def publicar(nombre, dato):
    if LOCAL.is_dir():
        ruta = LOCAL / "sale" / nombre
        ruta.parent.mkdir(parents=True, exist_ok=True)
        tmp = ruta.with_name(ruta.name + ".tmp")
        tmp.write_text(json.dumps(dato, ensure_ascii=False))
        tmp.chmod(0o644)
        tmp.replace(ruta)
    pedir("PUT", f"/{nombre}", json.dumps(dato, ensure_ascii=False).encode())


def borrar(nombre):
    try:
        pedir("DELETE", f"/{nombre}")
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise


def leer_local(prefijo, tope=64_000):
    """Pedidos de Hermes en este servidor. La carpeta la escribe un contenedor: no se siguen enlaces ni se leen archivos raros."""
    hay = []
    for e in sorted(os.scandir(LOCAL / "entra" / prefijo), key=lambda e: e.name) if (LOCAL / "entra" / prefijo).is_dir() and not (LOCAL / "entra" / prefijo).is_symlink() else []:
        if e.name.endswith(".tmp"):
            continue
        try:
            f = os.open(e.path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
            with os.fdopen(f, "rb") as a:
                if stat.S_ISREG(os.fstat(a.fileno()).st_mode):
                    hay.append((e.name, a.read(tope)))
        except OSError:
            pass
    return hay


def quitar_local(ruta):
    try:
        os.unlink(LOCAL / "entra" / ruta)
    except OSError:
        pass


_charlas = {"at": 0.0, "van": {}, "vienen": {}}
CHARLA = re.compile(r"^[a-z0-9_-]{1,40}\.json$")


def charlas():
    """Lleva y trae lo hablado: lo de este Hermes sale al buzón y lo de la Mac llega a su carpeta."""
    if not LOCAL.is_dir() or time.time() - _charlas["at"] < 9:
        return
    _charlas["at"] = time.time()
    for nombre, crudo in leer_local("charlas/nube", 4_000_000):
        if CHARLA.match(nombre) and _charlas["van"].get(nombre) != crudo:
            json.loads(crudo)
            pedir("PUT", f"/charlas/nube/{nombre}", crudo)
            _charlas["van"][nombre] = crudo
    x = ET.fromstring(pedir("GET", "?restype=container&comp=list&prefix=charlas/mac/").decode("utf-8-sig"))
    for b in x.iter("Blob"):
        ruta, etag = b.findtext("Name"), b.findtext("Properties/Etag")
        if CHARLA.match(ruta.rsplit("/", 1)[-1]) and _charlas["vienen"].get(ruta) != etag:
            destino = LOCAL / "sale" / ruta
            destino.parent.mkdir(parents=True, exist_ok=True)
            tmp = destino.with_name(destino.name + ".tmp")
            tmp.write_bytes(pedir("GET", f"/{ruta}"))
            tmp.chmod(0o644)
            tmp.replace(destino)
            _charlas["vienen"][ruta] = etag


def ts(*args):
    return subprocess.run(["tailscale", *args], capture_output=True, text=True, timeout=20)


_servido = {"modo": None}


def entrada():
    """Enlace para autorizar este servidor en la cuenta del dueño, o la dirección donde Hermes ya responde."""
    if not (LOCAL.is_dir() and Path("/usr/bin/tailscale").exists()):
        return None
    try:
        e = json.loads(ts("status", "--json").stdout)
        if e.get("BackendState") != "Running":
            _servido["modo"] = None
            if e.get("AuthURL"):
                _servido["sin_enlace"] = 0
                return {"enlace": e["AuthURL"]}
            # Justo cuando el dueño autoriza, hay un instante sin enlace y sin «Running»: un `up` ahí
            # botaría la autorización recién dada. Solo se pide otro si sigue sin entrar tras tres lecturas.
            _servido["sin_enlace"] = _servido.get("sin_enlace", 0) + 1 if e.get("BackendState") in ("NeedsLogin", "Stopped") else 0
            if _servido["sin_enlace"] >= 3:
                _servido["sin_enlace"] = 0
                ts("up", "--hostname=hermes", "--accept-dns=false", "--accept-routes=false", "--timeout=8s")
                e = json.loads(ts("status", "--json").stdout)
            return {"enlace": e["AuthURL"]} if e.get("AuthURL") else {}
        nombre = e["Self"]["DNSName"].rstrip(".")
        # Con certificados en la cuenta va por https (el micrófono lo exige); sin ellos, http dentro de la red cifrada.
        modo = "https" if e.get("CertDomains") else "http"
        if _servido["modo"] != modo:
            ts("serve", "reset")
            web = ts("serve", "--bg", f"--{modo}={443 if modo == 'https' else 80}", "http://127.0.0.1:31415")
            api = ts("serve", "--bg", f"--{modo}=8650", "http://127.0.0.1:8650")
            if web.returncode or api.returncode:
                print("aviso: serve", (web.stderr + api.stderr)[:300], flush=True)
                return {}
            _servido["modo"] = modo
        return {"direccion": f"{modo}://{nombre}"}
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as x:
        print("aviso: tailscale", type(x).__name__, flush=True)
        return {}


_entrada = {"valor": None, "at": 0.0}


def entrada_reciente():
    if time.time() - _entrada["at"] > 30:
        _entrada.update(valor=entrada(), at=time.time())
    return {"entrada": _entrada["valor"]} if _entrada["valor"] is not None else {}


def ahora():
    return int(time.time() * 1000)


def respaldo():
    try:
        return {"respaldoAt": int(json.loads(Path("/srv/hermes/respaldo.json").read_text())["at"])}
    except (OSError, ValueError, KeyError):
        return {}


def maquina():
    mem = {k: int(v.split()[0]) for k, v in (l.split(":") for l in Path("/proc/meminfo").read_text().splitlines())}
    return {"memoriaMb": round((mem["MemTotal"] - mem["MemAvailable"]) / 1024), "memoriaTotalMb": round(mem["MemTotal"] / 1024),
            "nucleos": os.cpu_count(), "carga": round(os.getloadavg()[0], 2),
            "encendidoS": int(float(Path("/proc/uptime").read_text().split()[0])), **entrada_reciente(), **respaldo()}


def pasos(salida):
    try:
        return [json.loads(l) for l in (salida / "avance.jsonl").read_text().splitlines() if l.endswith("}")][-200:]
    except (OSError, ValueError):
        return []


def correr(tarea):
    ident, salida = tarea["id"], TAREAS / tarea["id"] / "salida"
    TAREAS.mkdir(parents=True, exist_ok=True)
    log = open(TAREAS / f"{ident}.log", "w")
    env = {"PATH": os.environ["PATH"], "HOME": "/root", "TAREA_ID": ident, "LIMITE": "30m"}
    if tarea.get("rama"):
        env["RAMA"] = tarea["rama"]
    if tarea.get("sigue"):
        env |= {"ANTERIOR": tarea["sigue"], "HILO": tarea["hilo"]}
    tarea |= {"estado": "corriendo", "inicioAt": ahora(), "pasos": []}
    publicar(f"tareas/{ident}.json", tarea)
    p = subprocess.Popen(["hermes-tarea", tarea["repo"], tarea["pedido"]], stdout=log, stderr=subprocess.STDOUT, env=env)
    vistos = 0
    while p.poll() is None:
        time.sleep(2)
        try:
            nuevos = pasos(salida)
            if len(nuevos) != vistos:
                vistos = len(nuevos)
                publicar(f"tareas/{ident}.json", tarea | {"pasos": nuevos})
        except (OSError, ValueError) as e:
            print("aviso:", e, flush=True)
    detenida = ident in _detenidas
    fin = {"estado": "detenida" if detenida else "lista" if p.returncode == 0 else "fallo", "finAt": ahora(), "pasos": pasos(salida)}
    try:
        r = json.loads((salida / "resultado.json").read_text())
        fin |= {k: r.get(k) for k in ("resumen", "archivos", "modelo", "turnos", "base", "comprobacion")}
        parche = (salida / "cambios.patch").read_bytes()
        fin |= {"parche": parche[:MAX_PARCHE].decode("utf-8", "replace"), "parcheCortado": len(parche) > MAX_PARCHE}
    except (OSError, ValueError):
        if not detenida:
            ultima = Path(log.name).read_text().strip().splitlines()[-1:] or ["Terminó sin decir por qué."]
            fin["resumen"] = "Pasó el límite de 30 minutos." if p.returncode == 124 else ultima[0][:300]
    for intento in range(5):
        try:
            publicar(f"tareas/{ident}.json", tarea | fin)
            break
        except OSError:
            time.sleep(3 * (intento + 1))
    borrar(f"detener/{ident}")
    quitar_local(f"detener/{ident}")


def en_hilo(ident, hacer, *args):
    def cuerpo():
        try:
            hacer(*args)
        except Exception as e:
            print("aviso:", ident, type(e).__name__, e, flush=True)
        finally:
            _corriendo.pop(ident, None)
            _detenidas.discard(ident)
    _corriendo[ident] = h = threading.Thread(target=cuerpo, daemon=True)
    h.start()


def detener():
    pedidas = {n for n, _ in leer_local("detener")} | {n.split("/", 1)[1] for _, n in listar("detener/")}
    for ident in pedidas & set(_corriendo) - _detenidas:
        if subprocess.run(["docker", "kill", f"tarea-{ident}"], capture_output=True).returncode == 0:
            _detenidas.add(ident)


def entregar(ident, crudo):
    """El dueño aprobó: la rama y el pull request los hace hermes-github, que es quien tiene el permiso."""
    nombre = f"tareas/{ident}.json"
    t, p = json.loads(pedir("GET", f"/{nombre}")), json.loads(crudo)
    if t.get("estado") not in ("lista", "fallo") or not t.get("parche") or (t.get("pr") or {}).get("estado") == "listo":
        return
    publicar(nombre, t | {"pr": {"estado": "enviando", "at": ahora()}})
    r = subprocess.run(["hermes-github", "entregar", ident], capture_output=True, text=True, timeout=900,
                       input=json.dumps({"repo": t["repo"], "rama": t.get("rama"), "hilo": t.get("hilo"), "titulo": str(p["titulo"]), "texto": str(p["texto"])}))
    if r.stderr:
        print("aviso: entrega", r.stderr[-600:], flush=True)
    try:
        pr = json.loads(r.stdout)
    except ValueError:
        pr = {"estado": "fallo", "error": "La entrega no terminó. Vuelve a intentarlo."}
    publicar(nombre, t | {"pr": pr | {"at": ahora()}})


def entregas():
    for nombre, crudo in leer_local("entregar"):
        quitar_local(f"entregar/{nombre}")
        if ID.match(nombre):
            en_hilo(f"entrega-{nombre}", entregar, nombre, crudo)
    for _, ruta in listar("entregar/"):
        crudo, nombre = pedir("GET", f"/{ruta}"), ruta.split("/", 1)[1]
        borrar(ruta)
        if ID.match(nombre):
            en_hilo(f"entrega-{nombre}", entregar, nombre, crudo)


def rescatar():
    """Lo que quedó «corriendo» de un arranque anterior ya no corre: se dice."""
    for _, nombre in listar("tareas/"):
        t = json.loads(pedir("GET", f"/{nombre}"))
        if t.get("estado") == "corriendo":
            subprocess.run(["docker", "rm", "-f", f"tarea-{t['id']}"], capture_output=True)
            publicar(nombre, t | {"estado": "fallo", "finAt": ahora(), "resumen": "El servidor se reinició a mitad de la tarea."})
        elif (t.get("pr") or {}).get("estado") == "enviando":
            publicar(nombre, t | {"pr": {"estado": "fallo", "error": "El servidor se reinició a mitad de la entrega. Vuelve a intentarlo.", "at": ahora()}})


def atender(nombre, crudo):
    try:
        t = json.loads(crudo)
        vale = ID.match(str(t.get("id", ""))) and nombre == f"pedidos/{t['id']}.json" and all(isinstance(t.get(k), str) for k in ("repo", "pedido"))
    except (ValueError, AttributeError):
        vale = False
    if not vale:
        return
    t = {k: t.get(k) for k in ("id", "repo", "rama", "pedido", "creadaAt", "sigue")}
    t["hilo"] = t["id"]
    if t["sigue"]:
        try:
            t |= seguir(t)
        except (LookupError, OSError, ValueError) as e:
            motivo = str(e.args[0]) if isinstance(e, LookupError) and e.args else "No pude leer la tarea anterior."
            return publicar(f"tareas/{t['id']}.json", t | {"estado": "fallo", "finAt": ahora(), "pasos": [], "resumen": motivo})
    if t["hilo"] in _hilos:
        return publicar(f"tareas/{t['id']}.json", t | {"estado": "fallo", "finAt": ahora(), "pasos": [], "resumen": "Esa tarea todavía está corriendo."})
    _hilos.add(t["hilo"])
    en_hilo(t["id"], correr_uno, t)


def seguir(t):
    """El repo, la rama y el hilo salen de la tarea anterior, no del pedido: así una vuelta no lleva código de un repo a otro."""
    if not ID.match(str(t["sigue"])):
        raise LookupError("No existe la tarea anterior.")
    antes = json.loads(pedir("GET", f"/tareas/{t['sigue']}.json"))
    if antes.get("repo") != t["repo"]:
        raise LookupError("La tarea anterior es de otro repo.")
    hilo = antes.get("hilo") or antes["id"]
    if not ID.match(str(hilo)):
        raise LookupError("No existe la tarea anterior.")
    return {"rama": antes.get("rama"), "hilo": hilo}


def correr_uno(tarea):
    try:
        correr(tarea)
    finally:
        _hilos.discard(tarea["hilo"])


def traer_tareas():
    """Al arrancar, el Hermes de este servidor ve las tareas que ya existían."""
    for _, nombre in listar("tareas/")[-30:] if LOCAL.is_dir() else []:
        if not (LOCAL / "sale" / nombre).exists():
            publicar(nombre, json.loads(pedir("GET", f"/{nombre}")))


def main():
    listo, latido = False, 0.0
    while True:
        try:
            if not listo:
                rescatar()
                traer_tareas()
                listo = True
            if time.time() - latido > 15:
                latido = time.time()
                abiertas = [i for i in list(_corriendo) if not i.startswith("entrega-")]
                publicar("latido.json", {"at": ahora(), "tarea": next(iter(abiertas), None), "tareas": abiertas, "maximo": MAX_A_LA_VEZ, **maquina()})
            charlas()
            if _corriendo:
                detener()
            entregas()
            libres = MAX_A_LA_VEZ - sum(not i.startswith("entrega-") for i in list(_corriendo))
            for nombre, crudo in leer_local("pedidos")[:max(0, libres)]:
                quitar_local(f"pedidos/{nombre}")
                atender(f"pedidos/{nombre}", crudo)
                latido, libres = 0, libres - 1
            for _, nombre in listar("pedidos/")[:max(0, libres)]:
                crudo = pedir("GET", f"/{nombre}")
                borrar(nombre)
                atender(nombre, crudo)
                latido = 0
        except Exception as e:  # el servicio no se cae por un corte de red
            print("aviso:", type(e).__name__, e, flush=True)
            time.sleep(5)
        time.sleep(3)


main()
