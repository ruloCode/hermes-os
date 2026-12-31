import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { Hono } from "hono";
import type { EstadoTurno } from "@hermes/shared";

const dir = mkdtempSync(join(tmpdir(), "candado-"));
process.env.HERMES_FRENTES_DIR = dir;
process.env.HERMES_HOME = dir;
process.env.HERMES_DATA_DIR = join(dir, "data");
writeFileSync(join(dir, "frentes.json"), JSON.stringify({ frentes: [{ id: "plata", nombre: "Plata", candado: true, pendientes: true }, { id: "acme", nombre: "Acme" }, { id: "cuentas", nombre: "Cuentas", candado: true, finanzas: true }] }));

const { PASE_MS, abiertoPara, abrir, cambiarClave, conCandadoDe, crear, mountCandado, paseVale, seguir, taparEstado, taparEvento } = await import("./candado.js");
const { getFrente } = await import("./store.js");
const { esPrivada } = await import("./privado.js");
const { mountFrentesRoutes } = await import("./routes.js");
const { subscribe } = await import("../events.js");
const { emitirTurno } = await import("../agent/session.js");
const { agregar, avisarPendientes, hoyLocal } = await import("./pendientes.js");

const app = new Hono();
mountCandado(app);
mountFrentesRoutes(app);
app.get("/conversations/:project", (c) => c.json("hablado"));
app.post("/v1/chat/completions", (c) => c.json("respuesta"));
app.get("/finance/home", (c) => c.json("saldo"));
app.post("/finance/notifications", (c) => c.json("anotado"));
app.post("/tools/get_balance", (c) => c.json({ text: "saldo" }));
const json = { "Content-Type": "application/json" };
const clave = "una clave larga";

it("con candado siempre es privado", () => {
  assert.equal(getFrente("plata")!.privado, true);
  assert.equal(esPrivada("frente:plata"), true);
});

it("sin clave no abre nada, y lo demás sigue igual", async () => {
  for (const r of ["/frentes/plata", "/frentes/plata/messages", "/frentes/PLATA/pendientes", "/conversations/frente:plata", "/conversations/frente_plata"]) assert.equal((await app.request(r)).status, 423, r);
  assert.equal((await app.request("/v1/chat/completions", { method: "POST", headers: { "X-Hermes-Front": "plata" } })).status, 423);
  assert.equal((await app.request("/v1/chat/completions", { method: "POST" })).status, 200);
  assert.equal((await app.request("/conversations/general")).status, 200);
  assert.equal((await app.request("/frentes/acme/specs")).status, 200);
  assert.equal(conCandadoDe("frente:acme"), undefined);
});

it("la lista dice que existe, no qué se habló", async () => {
  const conv = join(dir, "data", "conversations");
  mkdirSync(conv, { recursive: true });
  writeFileSync(join(conv, "frente_plata.json"), JSON.stringify([{ role: "assistant", content: "Debes mil", ts: "2026-01-01T00:00:00Z" }]));
  await agregar(getFrente("plata")!, { texto: "Llamar al banco", fecha: hoyLocal() });
  const texto = await (await app.request("/frentes")).text();
  assert.match(texto, /"candado":"cerrado"/);
  assert.doesNotMatch(texto, /Debes mil|Llamar al banco/);
  const avisos: string[] = [];
  await avisarPendientes(async (n) => void avisos.push(n.body));
  assert.deepEqual(avisos, ["Ábrelo con tu huella para verlos."]);
});

it("se crea una vez, no se guarda en claro y el pase abre", async () => {
  assert.equal((await crear("corta")).ok, false);
  const r = await app.request("/candado", { method: "POST", headers: json, body: JSON.stringify({ clave }) });
  const { pase } = (await r.json()) as { pase: string };
  assert.equal(r.status, 200);
  assert.equal((await crear("otra clave larga")).ok, false);
  const archivo = join(dir, "privado", "candado.json");
  assert.doesNotMatch(readFileSync(archivo, "utf8"), /una clave/);
  assert.equal(statSync(archivo).mode & 0o777, 0o600);
  const m = await app.request("/frentes/plata/messages", { headers: { "X-Hermes-Candado": pase } });
  assert.equal(m.status, 200);
  assert.equal(m.headers.get("Cache-Control"), "no-store");
  assert.match(await (await app.request("/frentes", { headers: { "X-Hermes-Candado": pase } })).text(), /Debes mil/);
  assert.equal((await app.request(`/frentes/plata/messages?candado=${pase}`)).status, 200);
  await app.request("/candado/cerrar", { method: "POST", headers: { "X-Hermes-Candado": pase } });
  assert.equal((await app.request("/frentes/plata/messages", { headers: { "X-Hermes-Candado": pase } })).status, 423);
});

it("el pase vence sin uso y usarlo lo renueva", async () => {
  const t = Date.now();
  const r = await abrir(clave, t);
  assert.ok(r.ok);
  assert.equal(paseVale(r.pase, t + PASE_MS - 1), true);
  assert.equal(paseVale(r.pase, t + PASE_MS), false);
  assert.ok(seguir(r.pase, t + PASE_MS - 1));
  assert.equal(paseVale(r.pase, t + PASE_MS + 1), true);
  assert.equal(seguir(r.pase, t + 3 * PASE_MS), null);
});

it("frena los intentos, también si llegan juntos, y cambiarla cierra lo abierto", async () => {
  const t = Date.now();
  const antes = await abrir(clave, t);
  const l = await Promise.all(Array.from({ length: 8 }, (_, i) => abrir(`mala ${i} ${i}`, t)));
  assert.equal(l.filter((r) => !r.ok && r.esperar).length, 3);
  assert.equal((await abrir(clave, t + 1)).ok, false);
  assert.equal((await cambiarClave("no es esta", "nueva clave", t + 31_000)).ok, false);
  const r = await cambiarClave(clave, "nueva clave", t + 120_000);
  assert.ok(r.ok && antes.ok);
  assert.equal(paseVale(antes.pase, t), false);
  assert.equal((await abrir(clave, t + 121_000)).ok, false);
});

it("al teléfono se le cree la huella solo con su propia credencial", () => {
  const pide = (h: Record<string, string>, q: Record<string, string> = {}, method = "GET") => abiertoPara({ header: (n) => h[n], query: (n) => q[n], method }, "llave");
  const tel = { "X-Hermes-Client": "phone", "X-Hermes-Finance": "unlocked" };
  assert.equal(pide({ ...tel, Authorization: "Bearer del-telefono" }), true);
  assert.equal(pide({ ...tel, Authorization: "Bearer llave" }), false);
  assert.equal(pide({ ...tel, Authorization: "Bearer x" }, { key: "llave" }), false);
  assert.equal(pide(tel), false);
  assert.equal(pide({ "X-Hermes-Client": "phone", Authorization: "Bearer del-telefono" }), false);
});

it("los eventos cerrados no llevan texto", () => {
  const turno = { id: "m1", texto: "cuánto debo", adjuntos: [], ts: "t", respuesta: "mil", proceso: [{ t: "idea" as const, texto: "secreto" }], imagenes: [] };
  const e: EstadoTurno = { turno, cola: [{ id: "m2", texto: "otra", adjuntos: [], ts: "t" }] };
  const s = JSON.stringify([taparEstado(e), taparEvento({ k: "cola", cola: e.cola }), taparEvento({ k: "error", error: "mil" })]);
  assert.doesNotMatch(s, /cuánto|mil|secreto|otra/);
  assert.match(s, /m1.*m2/);
  assert.equal(taparEvento({ k: "texto", d: "mil" }), null);
  assert.equal(taparEvento({ k: "paso", name: "x", target: "mil" }), null);
});

it("la actividad de un agente privado sale sin detalle", () => {
  const vistos: unknown[] = [];
  const callar = subscribe((ev) => vistos.push([ev.detail, ev.private]));
  emitirTurno("plata", { kind: "text", detail: "Debes mil" });
  emitirTurno("acme", { kind: "text", detail: "hola" });
  callar();
  assert.deepEqual(vistos, [[undefined, true], ["hola", undefined]]);
});

it("la clave de finanzas cierra también la página, la voz y el asesor", async () => {
  const pide = (ruta: string, method = "GET", headers: Record<string, string> = {}) => app.request(ruta, { method, headers });
  assert.equal((await pide("/finance/home")).status, 423);
  assert.equal((await pide("/finance/home", "GET", { "X-Hermes-Client": "phone", "X-Hermes-Finance": "unlocked" })).status, 423, "sin credencial propia no se le cree");
  assert.equal((await pide("/finance/notifications", "POST")).status, 200);
  assert.match(((await (await pide("/tools/get_balance", "POST")).json()) as { text: string }).text, /bloqueadas/);
  assert.equal((await pide("/v1/chat/completions", "POST", { "X-Hermes-Project": "vida" })).status, 423);
  assert.equal((await pide("/conversations/vida")).status, 423);
  const r = await abrir("nueva clave", Date.now() + 200_000);
  assert.ok(r.ok);
  const p = { "X-Hermes-Candado": (r as { pase: string }).pase };
  assert.equal((await pide("/finance/home", "GET", p)).status, 200);
  assert.deepEqual(await (await pide("/tools/get_balance", "POST", p)).json(), { text: "saldo" });
  assert.equal((await pide("/v1/chat/completions", "POST", { ...p, "X-Hermes-Project": "vida" })).status, 200);
});
