import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { abiertos, aprieta, cuandoToca, fechaValida, type Pendiente } from "@hermes/shared";

const dir = mkdtempSync(join(tmpdir(), "pendientes-"));
process.env.HERMES_FRENTES_DIR = dir;
process.env.HERMES_DATA_DIR = join(dir, "data");
writeFileSync(join(dir, "frentes.json"), JSON.stringify({ frentes: [{ id: "cuerpo", nombre: "Cuerpo", privado: true, pendientes: true }, { id: "acme", nombre: "Acme" }] }));

const { esPrivada, carpetaPrivada } = await import("./privado.js");
const { getFrente } = await import("./store.js");
const { agregar, aplicar, avisarPendientes, cambiar, hoyLocal, listar, resumenPendientes } = await import("./pendientes.js");
const { leerCharlas } = await import("../memoria/fuentes-archivos.js");
const { checkTool } = await import("../agent/guardrails.js");

const p = (x: Partial<Pendiente>): Pendiente => ({ id: "a", texto: "x", creado: "2026-01-01", ...x });

it("ordena por fecha y hora, sin fecha al final y sin los hechos", () => {
  const l = [p({ id: "sin" }), p({ id: "tarde", fecha: "2026-05-02", hora: "15:00" }), p({ id: "temprano", fecha: "2026-05-02", hora: "08:00" }), p({ id: "listo", fecha: "2026-05-01", hecho: "x" })];
  assert.deepEqual(abiertos(l).map((x) => x.id), ["temprano", "tarde", "sin"]);
});

it("dice cuándo toca y qué aprieta", () => {
  const hoy = "2026-12-31";
  assert.equal(cuandoToca(p({ fecha: hoy, hora: "15:00" }), hoy), "Hoy, 3:00 p. m.");
  assert.equal(cuandoToca(p({ fecha: "2027-01-01", hora: "00:05" }), hoy), "Mañana, 12:05 a. m.");
  assert.equal(cuandoToca(p({ fecha: "2026-12-28" }), hoy), "Venció hace 3 días");
  assert.match(cuandoToca(p({ fecha: "2027-01-05" }), hoy), /^martes 5 de enero$/);
  assert.deepEqual([p({ fecha: "2027-01-01" }), p({ fecha: "2027-01-02" }), p({}), p({ fecha: hoy, hecho: "x" })].map((x) => aprieta(x, hoy)), [true, false, false, false]);
});

it("rechaza lo que no se entiende", () => {
  assert.equal(fechaValida("2026-02-31"), false);
  assert.throws(() => aplicar(p({}), { fecha: "mañana" }));
  assert.throws(() => aplicar(p({}), { hora: "10:00" }));
  assert.throws(() => aplicar(p({}), { texto: "  " }));
  assert.equal(aplicar(p({ fecha: "2026-05-02", hora: "10:00" }), { fecha: "" }).hora, undefined);
});

it("guarda, marca hecho, se deshace y lo resume", async () => {
  const f = getFrente("cuerpo")!;
  const [a] = await Promise.all([agregar(f, { texto: "Pedir cita", fecha: hoyLocal() }), agregar(f, { texto: "Llevar examen" })]);
  assert.deepEqual(await resumenPendientes(f), { abiertos: 2, aprietan: 1, sigue: "Hoy: Pedir cita" });
  await cambiar(f, a.id, { hecho: true });
  assert.equal((await resumenPendientes(f))!.abiertos, 1);
  await cambiar(f, a.id, { hecho: false });
  assert.equal((await listar(f)).length, 2);
  assert.equal(await resumenPendientes(getFrente("acme")!), undefined);
});

it("avisa una sola vez al día", async () => {
  const dichos: string[] = [];
  const mandar = async (n: { body: string }) => void dichos.push(n.body);
  assert.equal(await avisarPendientes(mandar), 1);
  assert.equal(await avisarPendientes(mandar), 0);
  assert.deepEqual(dichos, ["- Hoy: Pedir cita"]);
});

it("lo privado no entra al índice y su carpeta admite notas", async () => {
  assert.deepEqual(["frente:cuerpo", "frente_cuerpo", "frente:acme", "general"].map(esPrivada), [true, true, false, false]);
  const conv = join(dir, "data", "conversations");
  mkdirSync(conv, { recursive: true });
  const msg = [{ role: "user", content: "un mensaje suficientemente largo para entrar al índice de memoria", ts: "2026-01-01T00:00:00Z" }];
  for (const n of ["frente_cuerpo", "frente_acme"]) writeFileSync(join(conv, `${n}.json`), JSON.stringify(msg));
  assert.deepEqual((await leerCharlas(join(dir, "data"), join(dir, "nada"))).map((d) => d.project), ["frente_acme"]);
  assert.equal(checkTool("Write", { file_path: join(carpetaPrivada("cuerpo"), "historia.md") }).allowed, true);
  assert.equal(checkTool("Write", { file_path: join(dir, "frentes.json") }).allowed, false);
});
