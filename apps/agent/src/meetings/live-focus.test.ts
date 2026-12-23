import assert from "node:assert/strict";
import { test } from "node:test";
import { pickLiveHelp, type LiveHelpItem } from "@hermes/shared";

const h = (id: string, kind: LiveHelpItem["kind"], atMs: number, manual = false): LiveHelpItem => ({ id, kind, atMs, manual });
const none = new Set<string>();

test("de tres seguidas se destaca la pregunta dirigida al dueño", () => {
  const items = [h("a", "dato", 1000), h("b", "decir", 2000), h("c", "aportar", 3000)];
  assert.equal(pickLiveHelp(items, { current: null, shownMs: 0, gone: none }, 3000), "b");
});

test("la actual se queda si llega algo de menor o igual prioridad", () => {
  const items = [h("a", "aportar", 1000), h("b", "preguntar", 5000), h("c", "dato", 6000)];
  assert.equal(pickLiveHelp(items, { current: "a", shownMs: 5000, gone: none }, 6000), "a");
});

test("una más importante la reemplaza de una vez y la vieja no vuelve sola", () => {
  const items = [h("a", "aportar", 1000), h("b", "decir", 5000)];
  assert.equal(pickLiveHelp(items, { current: "a", shownMs: 100, gone: none }, 5000), "b");
  assert.equal(pickLiveHelp(items, { current: "b", shownMs: 90_000, gone: none }, 60_000), "b");
});

test("pasado el tiempo de lectura entra la que esperaba", () => {
  const items = [h("a", "decir", 1000), h("b", "dato", 20_000)];
  assert.equal(pickLiveHelp(items, { current: "a", shownMs: 61_000, gone: none }, 62_000), "b");
});

test("lo usado no vuelve y lo viejo no aparece como nuevo", () => {
  const items = [h("a", "decir", 1000), h("b", "dato", 2000)];
  assert.equal(pickLiveHelp(items, { current: "a", shownMs: 10, gone: new Set(["a"]) }, 3000), "b");
  assert.equal(pickLiveHelp(items, { current: "a", shownMs: 10, gone: new Set(["a"]) }, 200_000), null);
});

test("lo pedido a mano gana", () => {
  const items = [h("a", "decir", 1000), h("m", "entender", 1500, true)];
  assert.equal(pickLiveHelp(items, { current: "a", shownMs: 10, gone: none }, 1600), "m");
});
