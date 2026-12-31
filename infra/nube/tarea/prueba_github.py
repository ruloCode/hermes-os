"""python3 prueba_github.py — la entrega completa contra un GitHub de mentira y un repo local."""
import json, os, subprocess, tempfile, threading, unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

AQUI = Path(__file__).parent
T = Path(tempfile.mkdtemp())
G = lambda d, *a: subprocess.run(["git", "-C", str(d), "-c", "user.name=x", "-c", "user.email=x@x", *a], check=True, capture_output=True, text=True).stdout.strip()
VISTO, PRS = [], []


class Falso(BaseHTTPRequestHandler):
    def _(self):
        n = int(self.headers.get("Content-Length") or 0)
        d = json.loads(self.rfile.read(n)) if n else None
        VISTO.append((self.command, self.path, d))
        if "sinacceso" in self.path:
            self.send_response(404); self.end_headers(); return
        if self.path.endswith("/installation"): r = {"id": 7}
        elif self.path.endswith("/access_tokens"): r = {"token": "ghs_secreto"}
        elif "/pulls?" in self.path: r = PRS
        elif self.path.endswith("/pulls"): r = {"html_url": "https://x/pull/1", "number": 1}; PRS.append(r)
        else: r = {"default_branch": "main"}
        self.send_response(200); self.end_headers(); self.wfile.write(json.dumps(r).encode())
    do_GET = do_POST = _
    def log_message(self, *_): pass


class Entrega(unittest.TestCase):
    @classmethod
    def setUpClass(c):
        s = HTTPServer(("127.0.0.1", 0), Falso)
        threading.Thread(target=s.serve_forever, daemon=True).start()
        c.origen = T / "sitio/a/b.git"; c.origen.mkdir(parents=True)
        G(c.origen, "init", "-q", "--bare", "-b", "main"); G(c.origen, "config", "uploadpack.allowAnySHA1InWant", "true")
        w = T / "w"; w.mkdir(); G(w, "init", "-q", "-b", "main"); (w / "a.txt").write_text("uno\n"); G(w, "add", "."); G(w, "commit", "-qm", "1")
        G(w, "push", "-q", str(c.origen), "main"); c.base = G(w, "rev-parse", "HEAD")
        (w / "a.txt").write_text("dos\n"); c.parche = subprocess.run(["git", "-C", str(w), "diff", "--binary"], capture_output=True).stdout
        (T / "etc").mkdir(); (T / "etc/repos").write_text("a/b\na/sinacceso\n")
        subprocess.run(["openssl", "genrsa", "-out", str(T / "k.pem"), "2048"], check=True, capture_output=True)
        (T / "app.json").write_text(json.dumps({"id": 1, "pem": (T / "k.pem").read_text()}))
        c.env = os.environ | {"HERMES_GITHUB_API": f"http://127.0.0.1:{s.server_port}", "HERMES_GITHUB_SITIO": str(T / "sitio"), "HERMES_TAREAS": str(T / "tareas"),
                              "HERMES_ETC": str(T / "etc"), "HERMES_GITHUB_APP": str(T / "app.json"), "HERMES_SIN_DOCKER": "1"}

    def pedir(self, ident, parche=None, base=None, **p):
        d = T / "tareas" / ident / "salida"; d.mkdir(parents=True, exist_ok=True)
        (d / "cambios.patch").write_bytes(self.parche if parche is None else parche)
        (d / "resultado.json").write_text(json.dumps({"base": base or self.base}))
        r = subprocess.run([str(AQUI / "hermes-github"), "entregar", ident], env=self.env, capture_output=True, text=True,
                           input=json.dumps({"repo": "a/b", "rama": None, "titulo": "Cambio", "texto": "qué cambió"} | p))
        self.assertNotIn("ghs_secreto", r.stdout + r.stderr)
        return json.loads(r.stdout)

    def test_entrega_y_repite_sin_duplicar(self):
        r = self.pedir("tarea-0001")
        self.assertEqual((r["estado"], r["numero"], r["rama"]), ("listo", 1, "hermes/tarea-0001"), r)
        self.assertEqual(G(self.origen, "show", "hermes/tarea-0001:a.txt"), "dos")
        self.assertEqual(G(self.origen, "show", "main:a.txt"), "uno")
        self.assertEqual(self.pedir("tarea-0001")["estado"], "listo")
        self.assertEqual(sum(1 for m, p, _ in VISTO if (m, p) == ("POST", "/repos/a/b/pulls")), 1)
        pedido = next(d for m, p, d in VISTO if p.endswith("/access_tokens"))
        self.assertEqual(pedido["repositories"], ["b"])
        self.assertEqual([x.name for x in (T / "tareas").glob("entrega-*")], [])

    def test_otra_vuelta_actualiza_la_misma_rama(self):
        self.pedir("tarea-0010")
        otro = self.parche.replace(b"+dos", b"+tres")
        r = self.pedir("tarea-0011", parche=otro, hilo="tarea-0010")
        self.assertEqual((r["estado"], r["rama"]), ("listo", "hermes/tarea-0010"), r)
        self.assertEqual(G(self.origen, "show", "hermes/tarea-0010:a.txt"), "tres")
        self.assertEqual(self.pedir("tarea-0012", hilo="../main")["estado"], "fallo")

    def test_rechaza_lo_que_no_debe(self):
        self.assertIn("lista", self.pedir("tarea-0002", repo="otro/repo")["error"])
        self.assertIn("acceso", self.pedir("tarea-0003", repo="a/sinacceso")["error"])
        self.assertIn("cambios", self.pedir("tarea-0004", parche=b"")["error"])
        malo = b"diff --git a/.git/config b/.git/config\nnew file mode 100644\n--- /dev/null\n+++ b/.git/config\n@@ -0,0 +1 @@\n+x\n"
        self.assertEqual(self.pedir("tarea-0005", parche=malo)["estado"], "fallo")
        self.assertEqual(self.pedir("tarea-0006", rama="hermes/otra")["estado"], "fallo")
        self.assertEqual(self.pedir("tarea-0007", base="$(id)")["estado"], "fallo")


unittest.main()
