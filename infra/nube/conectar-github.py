#!/usr/bin/env python3
"""Crea la app de GitHub de este servidor con dos clics tuyos y guarda su llave en Key Vault.

Abre http://localhost:8799, confirma en GitHub y elige los repos. La llave pasa de GitHub a Azure sin
mostrarse. La app puede escribir ramas y abrir pull requests; no puede tocar .github/workflows ni ajustes.
"""
import html, json, os, secrets, subprocess, sys, tempfile, urllib.parse, urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

AQUI, PUERTO, ESTADO = Path(__file__).parent, 8799, secrets.token_urlsafe(24)
MANIFIESTO = {
    "name": f"hermes-nube-{secrets.token_hex(3)}", "url": "https://github.com/ruloCode/hermes-os",
    "redirect_url": f"http://localhost:{PUERTO}/listo", "public": True,
    "description": "Entrega como pull request lo que Hermes trabaja en su servidor.",
    "default_permissions": {"contents": "write", "pull_requests": "write", "metadata": "read"}, "default_events": [],
}
PAGINA = """<!doctype html><html lang=es><meta charset=utf-8><meta name=viewport content="width=device-width"><title>Conectar GitHub</title>
<body style="font:16px/1.5 system-ui;max-width:32rem;margin:12vh auto;padding:0 1rem">%s</body></html>"""


def guardar(app):
    boveda = subprocess.run(["terraform", "output", "-raw", "boveda"], cwd=AQUI, capture_output=True, text=True, check=True).stdout
    f, ruta = tempfile.mkstemp()  # nace con permisos 600
    try:
        with os.fdopen(f, "w") as a:
            json.dump({k: app[k] for k in ("id", "slug", "pem")}, a)
        subprocess.run([str(AQUI / "az-propio.sh"), "keyvault", "secret", "set", "--vault-name", boveda, "--name", "github-app", "--file", ruta, "-o", "none"], check=True, capture_output=True)
    finally:
        os.unlink(ruta)


class Puerta(BaseHTTPRequestHandler):
    def responder(self, cuerpo, codigo=200, ir=None):
        self.send_response(302 if ir else codigo)
        if ir:
            self.send_header("Location", ir)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write((PAGINA % cuerpo).encode())

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(u.query)
        if u.path == "/":
            return self.responder(
                f"<h1 style='font-size:1.4rem'>Conectar GitHub con tu servidor</h1><p>GitHub te pedirá confirmar. Después elige <b>solo</b> los repos que Hermes puede trabajar.</p>"
                f"<form method=post action='https://github.com/settings/apps/new?state={ESTADO}'><input type=hidden name=manifest value='{html.escape(json.dumps(MANIFIESTO), quote=True)}'>"
                "<button style='font:inherit;padding:.6rem 1rem'>Continuar en GitHub</button></form>")
        if u.path != "/listo" or not secrets.compare_digest(q.get("state", [""])[0], ESTADO) or not q.get("code"):
            return self.responder("<p>Ese enlace no es válido. Vuelve a empezar.</p>", 400)
        try:
            r = urllib.request.Request(f"https://api.github.com/app-manifests/{urllib.parse.quote(q['code'][0], safe='')}/conversions", method="POST",
                                       headers={"Accept": "application/vnd.github+json", "User-Agent": "hermes"})
            app = json.load(urllib.request.urlopen(r, timeout=20))
            guardar(app)
        except Exception as e:
            print("FALLO", type(e).__name__, flush=True)
            return self.responder("<p>No pude guardar la llave en Azure. Borra la app en GitHub y vuelve a intentarlo.</p>", 500)
        print(f"LISTO: app {app['slug']} creada y su llave guardada en Azure", flush=True)
        self.responder("", ir=f"https://github.com/apps/{app['slug']}/installations/new")
        self.server.hecho = True

    def log_message(self, *_):
        pass  # el código temporal de GitHub viene en la dirección: no se registra


s = HTTPServer(("127.0.0.1", PUERTO), Puerta)
s.hecho = False
print(f"Abre http://localhost:{PUERTO}", flush=True)
while not s.hecho:
    s.handle_request()
