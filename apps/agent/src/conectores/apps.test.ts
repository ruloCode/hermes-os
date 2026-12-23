import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { crearApps, escribe, type Apps } from "./apps.js";
import { CATALOGO, type AppCatalogo } from "./catalogo.js";
import { legible, pedirPermiso, permisosDe, responderPermiso, soltarPermisos } from "./permisos.js";
import { usarApp } from "./puente.js";
import { PermisoRechazado } from "./registro.js";
import { bloqueDeVersion, bloquesDeEstado, conectorDeServidor } from "./servidores.js";
import { servicioFalso } from "./servicio-falso.js";

const puertoLibre = () =>
  new Promise<number>((ok) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address() as { port: number };
      s.close(() => ok(port));
    });
  });

describe("apps conectadas", () => {
  let s: Awaited<ReturnType<typeof servicioFalso>>;
  let dir: string;
  let puerto: number;
  let apps: Apps;
  let a: AppCatalogo;
  const crear = () => crearApps({ catalogo: [a], dir, puerto });
  const archivo = () => join(dir, "secrets", "apps", "falsa.json");
  // fetch sigue la vuelta a localhost como lo haría el navegador.
  const autorizar = async (frente?: string) => {
    assert.equal((await fetch(await apps.iniciar("falsa", frente))).status, 200);
    for (let i = 0; i < 100 && apps.autorizando("falsa"); i++) await new Promise((r) => setTimeout(r, 20));
  };
  const texto = (r: Awaited<ReturnType<typeof usarApp>>) => (r.content[0] as { text: string }).text;

  before(async () => {
    s = await servicioFalso();
    dir = mkdtempSync(join(tmpdir(), "hermes-apps-"));
    puerto = await puertoLibre();
    a = { id: "falsa", nombre: "Falsa", resumen: "", categoria: "trabajo", url: s.url, puede: [] };
    apps = crear();
  });
  after(async () => {
    await apps.cerrar();
    await s.cerrar();
    rmSync(dir, { recursive: true });
  });

  it("se conecta, guarda el permiso en 600 y la estrena el agente que la pidió", async () => {
    assert.equal(apps.conectada("falsa"), false);
    await autorizar("uno");
    assert.equal(apps.error("falsa"), null);
    assert.equal(apps.conectada("falsa"), true);
    assert.equal(statSync(archivo()).mode & 0o777, 0o600);
    assert.deepEqual(apps.herramientas("falsa").map((t) => [t.name, escribe(t)]), [["buscar", false], ["crear", true]]);
    assert.deepEqual([apps.de("uno").length, apps.de("dos").length], [1, 0]);
  });

  it("otro proceso la encuentra conectada", async () => {
    const otra = crear();
    assert.equal(otra.conectada("falsa"), true);
    await otra.probar("falsa");
    await otra.cerrar();
  });

  it("leer es libre; cambiar espera el sí; otro agente no entra", async () => {
    const nunca = async () => assert.fail("no debía preguntar");
    assert.equal(texto(await usarApp(apps, a, "uno", "buscar", {}, nunca)), "Hay 3 páginas.");
    assert.match(texto(await usarApp(apps, a, "dos", "buscar", {}, nunca)), /ya no puede usar/);
    assert.match(texto(await usarApp(apps, a, "uno", "crear", { titulo: "x" }, async () => "no")), /dijo que no/);
    assert.match(texto(await usarApp(apps, a, "uno", "crear", { titulo: "x" }, async () => "nadie")), /no respondió/);
    assert.match(texto(await usarApp(apps, a, "uno", "crear", { titulo: "x" }, null)), /conversación de la web/);
    // Le quitan la app mientras espera la respuesta.
    const quitada = await usarApp(apps, a, "uno", "crear", { titulo: "x" }, async () => (apps.elegirAgentes("falsa", []), "si"));
    assert.match(texto(quitada), /ya no puede usar/);
    apps.elegirAgentes("falsa", ["uno"]);
    assert.deepEqual(s.estado.escrito, []);
    assert.equal(texto(await usarApp(apps, a, "uno", "crear", { titulo: "x" }, async () => "si")), "Página creada.");
    assert.deepEqual(s.estado.escrito, [{ titulo: "x" }]);
  });

  it("renueva una sola vez aunque lleguen varias a la vez", async () => {
    s.estado.venceS = 1; // Todo lo que vence en menos de un minuto se renueva antes de usarlo.
    await autorizar();
    s.estado.venceS = 3600;
    const antes = s.estado.renovaciones;
    await Promise.all([apps.probar("falsa"), apps.probar("falsa"), apps.llamar("falsa", "buscar", {})]);
    assert.equal(s.estado.renovaciones, antes + 1);
  });

  it("volver a autorizar a medias no pierde el permiso que servía", async () => {
    await apps.iniciar("falsa");
    await apps.probar("falsa");
  });

  it("si revocan el permiso lo dice, y se arregla volviendo a conectarla", async () => {
    s.revocar();
    await assert.rejects(apps.probar("falsa"), PermisoRechazado);
    assert.equal(apps.conectada("falsa"), true);
    await autorizar("dos");
    await apps.probar("falsa");
    assert.deepEqual(apps.agentes("falsa"), ["uno"]);
  });

  it("desconectar borra el permiso", async () => {
    await apps.desconectar("falsa");
    assert.equal(existsSync(archivo()), false);
    assert.equal(apps.de("uno").length, 0);
    await assert.rejects(apps.llamar("falsa", "buscar", {}));
  });

  it("el catálogo no repite ids y todo va por https", () => {
    assert.equal(new Set(CATALOGO.map((x) => x.id)).size, CATALOGO.length);
    for (const x of CATALOGO) assert.match(x.url, /^https:\/\//);
  });
});

describe("permisos", () => {
  const d = { frente: "uno", app: "Falsa", herramienta: "Crear", descripcion: "", args: { titulo: "x" } };

  it("espera la respuesta y solo vale una vez", async () => {
    const r = pedirPermiso(d);
    const [p] = permisosDe("uno");
    assert.equal(p.datos, "titulo: x");
    assert.equal(permisosDe("dos").length, 0);
    assert.equal(responderPermiso(p.id, true), true);
    assert.equal(await r, "si");
    assert.equal(responderPermiso(p.id, true), false);
  });

  it("vence, y si el turno se detiene ya no se puede aprobar", async () => {
    assert.equal(await pedirPermiso(d, { esperaMs: 5 }), "nadie");
    const r = pedirPermiso(d);
    soltarPermisos("uno");
    assert.equal(await r, "nadie");
    assert.deepEqual(permisosDe("uno"), []);
  });

  it("muestra entero lo que se va a enviar", () => {
    const largo = "z".repeat(5000);
    assert.ok(legible({ a: largo, b: { c: 1 } }).includes(largo));
  });
});

describe("servidor como conector", () => {
  const estado = JSON.stringify({ servicios: { web: "Up 3 days (healthy)", db: "Exited (1)" }, bots: { x: { estado: "ok", fin: "2026-12-23T10:00:00Z" }, y: { estado: "clave_rechazada", alerta: true } }, cola: 3 });
  const sha = "a".repeat(40);
  const version = `main ${sha}\nweb: igual a main\nbot: 2 archivos distintos o ausentes`;

  it("lee servicios, bots y versión; lo que no reconoce lo omite", () => {
    const [serv, bots] = bloquesDeEstado(estado);
    assert.deepEqual(serv.filas.map((f) => [f.valor, f.tono]), [["Funciona", "bien"], ["Revisar", "mal"]]);
    assert.deepEqual(serv.filas.map((f) => f.mas), ["Encendido hace 3 días", "Exited (1)"]);
    assert.deepEqual(bots.filas.map((f) => [f.valor, f.tono]), [["Ok", "bien"], ["Clave rechazada", "mal"]]);
    assert.deepEqual(bloqueDeVersion(version)?.filas.map((f) => f.valor), ["Al día", "2 archivos distintos"]);
    assert.deepEqual(bloquesDeEstado("no es json"), []);
    assert.equal(bloqueDeVersion("error"), null);
  });

  it("solo consulta, y distingue llave rechazada de caída", async () => {
    const f = { id: "uno", nombre: "Uno" } as Parameters<typeof conectorDeServidor>[0];
    const cfg = { nombre: "VPS", host: "h", usuario: "u", llave: "/k", acciones: ["estado", "version", "reiniciar <servicio>"], cambios: ["reiniciar"] };
    const pedidas: string[] = [];
    const c = conectorDeServidor(f, cfg, async (args) => {
      pedidas.push(args.at(-1)!);
      return { codigo: 0, texto: args.at(-1) === "estado" ? estado : version };
    });
    await c.probar();
    assert.deepEqual(pedidas.sort(), ["estado", "version"]);
    assert.equal(c.bloques!().length, 3);
    assert.deepEqual(c.puede.map((p) => p.escribe), [false, false, true]);
    await assert.rejects(conectorDeServidor(f, cfg, async () => ({ codigo: 255, texto: "Permission denied (publickey)" })).probar(), PermisoRechazado);
    await assert.rejects(conectorDeServidor(f, cfg, async () => ({ codigo: 255, texto: "timed out" })).probar(), (e) => !(e instanceof PermisoRechazado));
  });
});
