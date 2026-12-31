import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { NUBE_SIN_NOTICIAS_MS, errorDeEntrega, errorDePedido, hilosDeNube, nubeViva, tareaAbierta, type ServidorNube, type TareaNube } from "@hermes/shared";
import { leer, leerLista, listar, quitar } from "./buzon.js";
import { rutaEnNube, toolsApagadas } from "./modo.js";
import { pedirTarea, seguirTarea } from "./routes.js";

const repos = [{ repo: "a/b" }];

test("solo acepta repos de la lista y pedidos con texto", () => {
  assert.equal(errorDePedido("a/b", "arregla esto", repos), null);
  assert.match(errorDePedido("a/c", "x", repos)!, /lista/);
  assert.match(errorDePedido("a/b", "   ", repos)!, /Escribe/);
  assert.match(errorDePedido("a/b", undefined, repos)!, /Escribe/);
  assert.match(errorDePedido("a/b", "x".repeat(8001), repos)!, /largo/);
});

test("sin noticias recientes el servidor no se da por vivo", () => {
  const s = { at: 1_000_000 } as ServidorNube;
  assert.equal(nubeViva(s, 1_000_000 + NUBE_SIN_NOTICIAS_MS - 1), true);
  assert.equal(nubeViva(s, 1_000_000 + NUBE_SIN_NOTICIAS_MS), false);
  assert.equal(nubeViva(null, 0), false);
});

test("una tarea detenida o fallida ya no está abierta", () => {
  assert.deepEqual((["en_espera", "corriendo", "lista", "fallo", "detenida"] as const).map((estado) => tareaAbierta({ estado })), [true, true, false, false, false]);
});

test("lee la lista de Azure, también vacía", () => {
  const xml = `<Blobs><Blob><Name>tareas/1.json</Name><Properties><Etag>0x1</Etag></Properties></Blob><Blob><Name>tareas/2.json</Name><Properties><Etag>0x2</Etag></Properties></Blob></Blobs>`;
  assert.deepEqual(leerLista(xml), [{ nombre: "tareas/1.json", etag: "0x1" }, { nombre: "tareas/2.json", etag: "0x2" }]);
  assert.deepEqual(leerLista("<Blobs />"), []);
});

test("en la nube solo pasan las rutas de la lista; las de la Mac no", () => {
  const si: [string, string][] = [["GET", "/health"], ["GET", "/frentes/hermes/messages"], ["POST", "/frentes/personales/mensajes"], ["POST", "/frentes/hermes/turno/detener"], ["DELETE", "/frentes/hermes/cola/abc"], ["GET", "/nube"], ["POST", "/nube/tareas"], ["POST", "/nube/tareas/20261228-abc/entregar"], ["POST", "/nube/tareas/20261228-abc/seguir"], ["OPTIONS", "/mac/open"]];
  const no: [string, string][] = [["POST", "/mac/open"], ["POST", "/tasks"], ["POST", "/v1/chat/completions"], ["GET", "/frentesx"], ["GET", "/finance/summary"], ["POST", "/frentes/hermes/specs/x/aprobar"], ["POST", "/office/runs"], ["GET", "/conectores"], ["PUT", "/frentes/hermes"]];
  for (const [m, p] of si) assert.equal(rutaEnNube(m, p), true, `${m} ${p}`);
  for (const [m, p] of no) assert.equal(rutaEnNube(m, p), false, `${m} ${p}`);
});

test("en la nube se apagan la terminal y las tools de la Mac; en la Mac, ninguna", () => {
  const todas = ["mcp__hermes__mac_open", "mcp__hermes__search_vault", "mcp__hermes__una_nueva"];
  assert.deepEqual(toolsApagadas(todas), []);
  process.env.HERMES_NUBE = "on";
  try {
    const fuera = toolsApagadas(todas);
    assert.ok(["Bash", "mcp__hermes__mac_open", "mcp__hermes__una_nueva"].every((t) => fuera.includes(t)));
    assert.ok(!fuera.includes("mcp__hermes__search_vault"));
  } finally {
    delete process.env.HERMES_NUBE;
  }
});

test("el buzón de carpeta: Hermes escribe en entra/ y lee lo del servidor en sale/", async () => {
  const carpeta = mkdtempSync(join(tmpdir(), "buzon-"));
  const c = { carpeta, buzon: "", sesion: "", repos };
  const r = await pedirTarea(c, "a/b", "arregla esto");
  assert.ok(r.ok);
  assert.deepEqual((await listar(c, "pedidos/")).map((e) => e.nombre), [`pedidos/${r.id}.json`]);
  assert.equal((await leer<{ pedido: string }>(c, `pedidos/${r.id}.json`))?.pedido, "arregla esto");
  assert.equal(existsSync(join(carpeta, "entra", "pedidos", `${r.id}.json`)), true);
  assert.equal(await leer(c, "latido.json"), null);
  assert.equal(await quitar(c, `pedidos/${r.id}.json`), true);
  assert.equal(await quitar(c, `pedidos/${r.id}.json`), false);
  assert.equal((await pedirTarea(c, "x/y", "arregla esto")).ok, false);
});

const tarea = (id: string, mas: Partial<TareaNube> = {}): TareaNube => ({ id, repo: "a/b", pedido: "x", estado: "lista", creadaAt: 1, pasos: [], ...mas });

test("las vueltas de una tarea van juntas y conservan su pull request", () => {
  const pr = { estado: "listo", at: 1, numero: 7 } as const;
  const h = hilosDeNube([tarea("20260103-c", { hilo: "20260101-a", sigue: "20260101-a" }), tarea("20260102-b"), tarea("20260101-a", { pr })]);
  assert.deepEqual(h.map((x) => [x.id, x.vueltas.map((t) => t.id), x.ultima.id, x.pr?.numero]), [
    ["20260101-a", ["20260101-a", "20260103-c"], "20260103-c", 7],
    ["20260102-b", ["20260102-b"], "20260102-b", undefined],
  ]);
});

test("seguir una tarea parte de su última vuelta, y no con una corriendo", async () => {
  const carpeta = mkdtempSync(join(tmpdir(), "buzon-"));
  const c = { carpeta, buzon: "", sesion: "", repos: [...repos, { repo: "a/otro" }] };
  mkdirSync(join(carpeta, "sale", "tareas"), { recursive: true });
  const publicar = (t: TareaNube) => writeFileSync(join(carpeta, "sale", "tareas", `${t.id}.json`), JSON.stringify(t));
  publicar(tarea("20260101-aaaa", { rama: "dev" }));
  publicar(tarea("20260102-bbbb", { hilo: "20260101-aaaa", sigue: "20260101-aaaa", rama: "dev" }));
  const r = await seguirTarea(c, "20260101-aaaa", "ajusta esto");
  assert.ok(r.ok);
  const p = await leer<TareaNube>(c, `pedidos/${r.id}.json`);
  assert.deepEqual([p?.sigue, p?.hilo, p?.repo, p?.rama], ["20260102-bbbb", "20260101-aaaa", "a/b", "dev"]);
  assert.match(((await seguirTarea(c, "20260101-aaaa", "otra")) as { error: string }).error, /Espera/);
  assert.equal((await seguirTarea(c, "no-existe", "x")).ok, false);
});

test("solo se entrega una tarea terminada, con cambios y una sola vez", () => {
  const t = { estado: "lista", parche: "diff" } as const;
  assert.equal(errorDeEntrega(t, "Título", ""), null);
  assert.equal(errorDeEntrega({ ...t, pr: { estado: "fallo", at: 1 } }, "Título", ""), null);
  for (const [tarea, titulo] of [[null, "x"], [{ ...t, estado: "corriendo" }, "x"], [{ ...t, estado: "detenida" }, "x"], [{ estado: "lista" }, "x"], [t, "  "], [{ ...t, pr: { estado: "listo", at: 1 } }, "x"], [{ ...t, pr: { estado: "enviando", at: 1 } }, "x"]] as const)
    assert.ok(errorDeEntrega(tarea, titulo, ""));
});
