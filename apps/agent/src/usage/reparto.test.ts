// En qué se fue el gasto: dos registros, sin contar dos veces y sin inventar dueño.
import assert from "node:assert/strict";
import { test } from "node:test";
import { nombreDeModelo, normalizeFrentes, parseCallEntry, repartoDeUso, tareaDeUso, type CallEntry, type SpendEntry } from "@hermes/shared";
import { catalogView } from "../agent/models.js";

const frentes = normalizeFrentes([{ id: "acme", nombre: "Acme", proyectos: ["acme-web"] }]);
const call = (over: Partial<CallEntry>): CallEntry => ({
  ts: "2026-01-05T12:00:00Z", feature: "copilot.team", model: "m", models: ["m"], input: 1, output: 1, cacheRead: 0, cacheWrite: 0,
  costUsd: 1, ms: 1, ttftMs: null, turns: 1, status: "ok", ...over,
});
const run = (over: Partial<SpendEntry>): SpendEntry => ({
  ts: "2026-01-05T12:00:00Z", id: "r", source: "run", project: "acme-web", title: "t", costUsd: 1, tokens: null, models: [], status: "done", ...over,
});
const como = (l: { nombre: string; parte: number }[]) => Object.fromEntries(l.map((x) => [x.nombre, Math.round(x.parte * 100)]));

test("por agente: el frente anotado manda, luego el proyecto; lo de fondo no es de nadie", () => {
  const r = repartoDeUso(
    [
      call({ project: "acme-web", costUsd: 4 }),
      call({ frente: "acme", feature: "dictation.clean", costUsd: 1 }),
      call({ project: "suelto", costUsd: 1 }),
      call({ feature: "chat", costUsd: 1 }),
      call({ feature: "pulse", costUsd: 3 }),
      call({ costUsd: null, project: "acme-web" }),
    ],
    [],
    frentes,
  );
  assert.deepEqual(como(r.agentes), { Acme: 50, "Sin agente": 30, Hermes: 20 });
  assert.equal(r.agentes[1].id, null);
});

test("las corridas por terminal suman; las tareas del SDK ya estaban en el otro registro", () => {
  const r = repartoDeUso([call({ costUsd: 1, project: "acme-web" })], [run({ costUsd: 3 }), run({ source: "task", costUsd: 99 })], frentes);
  assert.deepEqual(como(r.tareas), { Implementar: 75, "Juntas en vivo": 25 });
});

test("por modelo: un run con varios modelos se reparte y las partes suman 1", () => {
  const models = [
    { model: "x", costUsd: 3, tokens: null },
    { model: "y", costUsd: 1, tokens: null },
  ] as unknown as SpendEntry["models"];
  const r = repartoDeUso([call({ costUsd: 4, model: "y" })], [run({ costUsd: 4, models })], frentes);
  assert.deepEqual(como(r.modelos), { y: 63, x: 38 });
  for (const l of [r.agentes, r.tareas, r.modelos]) assert.ok(Math.abs(l.reduce((s, x) => s + x.parte, 0) - 1) < 1e-9);
});

test("sin gasto no hay filas (ni ceros)", () => {
  assert.deepEqual(repartoDeUso([], [], frentes), { agentes: [], tareas: [], modelos: [] });
});

test("nombres legibles: con versión, con fecha y con sufijo", () => {
  const p = "claude";
  assert.equal(nombreDeModelo(`${p}-opus-5-5[1m]`), "Opus 5.5");
  assert.equal(nombreDeModelo(`${p}-haiku-4-5-20251001`), "Haiku 4.5");
  assert.equal(nombreDeModelo(`${p}-opus-5`), "Opus 5");
  assert.equal(nombreDeModelo("otro-modelo"), "otro-modelo");
});

test("el agente anotado sobrevive a la lectura y lo de juntas no cae «de fondo»", () => {
  assert.equal(parseCallEntry(JSON.stringify(call({ frente: "acme" })))?.frente, "acme");
  for (const { feature } of catalogView()) if (/^(meetings|copilot)\./.test(feature) && feature !== "copilot.vision") assert.notEqual(tareaDeUso(feature), "De fondo", feature);
});
