import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

process.env.HERMES_DATA_DIR = mkdtempSync(join(tmpdir(), "charlas-"));
const { nuevos, paraPublicar, sinContar, sincronizar } = await import("./charlas.js");
const { appendTurn, getConversation } = await import("../conversations.js");

const t = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString();
const par = (n: number, u: string, a: string, extra = {}) => [
  { role: "user" as const, content: u, ts: t(n), ...extra },
  { role: "assistant" as const, content: a, ts: t(n), ...extra },
];

test("lo que nombra a un cliente o lleva una clave no sale, con su pareja", () => {
  const msgs = [...par(1, "hola", "qué tal"), ...par(2, "sigue", "lo de ACME quedó"), ...par(3, "mi token: abcdefgh1234", "ok"), ...par(4, "de allá", "sí", { de: "nube" })];
  assert.deepEqual(paraPublicar(msgs, /acme/i).map((m) => m.content), ["hola", "qué tal"]);
});

test("no viaja el proceso ni las tarjetas", () => {
  const [m] = paraPublicar([{ role: "assistant", content: "x", ts: t(1), proceso: [], sessionId: "s" }], null);
  assert.deepEqual(m, { role: "assistant", content: "x", ts: t(1) });
});

test("solo junta lo posterior a la marca y con forma de mensaje", () => {
  const mensajes = [...par(1, "a", "b"), ...par(2, "c", "d"), { role: "system", content: "x", ts: t(3) }, null, { role: "user", content: 1, ts: t(3) }];
  assert.deepEqual(nuevos({ mensajes }, t(1)).map((m) => m.content), ["c", "d"]);
  assert.deepEqual(nuevos(null, ""), []);
});

test("el agente se entera de lo que llegó después de su última respuesta, aunque se hablara antes", () => {
  const msgs = [...par(1, "viejo", "viejo", { de: "nube", llegado: t(2) }), ...par(3, "allá", "allá", { de: "nube", llegado: t(9) }), ...par(5, "aquí", "aquí")];
  assert.deepEqual(sinContar(msgs).map((m) => m.content), ["allá", "allá"]);
});

test("ida y regreso: junta una vez, no devuelve lo ajeno y no revive lo ya juntado", async () => {
  const carpeta = mkdtempSync(join(tmpdir(), "buzon-"));
  const c = { buzon: "", sesion: "", repos: [], carpeta };
  const r = { ids: ["hermes"], saltar: null };
  mkdirSync(join(carpeta, "sale/charlas/mac"), { recursive: true });
  const mac = join(carpeta, "sale/charlas/mac/hermes.json");
  writeFileSync(mac, JSON.stringify({ mensajes: par(1, "desde la mac", "listo") }));
  await appendTurn("frente:hermes", "desde la nube", "ok");
  await sincronizar(c, "nube", r);
  await sincronizar(c, "nube", r);
  const todos = await getConversation("frente:hermes");
  assert.deepEqual(todos.map((m) => [m.content, m.de]), [["desde la mac", "mac"], ["listo", "mac"], ["desde la nube", undefined], ["ok", undefined]]);
  const { readFileSync } = await import("node:fs");
  const salio = JSON.parse(readFileSync(join(carpeta, "entra/charlas/nube/hermes.json"), "utf8"));
  assert.deepEqual(salio.mensajes.map((m: { content: string }) => m.content), ["desde la nube", "ok"]);
});
