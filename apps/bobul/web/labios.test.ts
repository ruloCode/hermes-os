import assert from "node:assert/strict";
import { test } from "node:test";
import { lipsFrom, pieces, type Sound } from "./labios.ts";

const mama: Sound[] = [["^", 0.1], ["m", 0.05], ["a", 0.07], ["m", 0.023], ["ˈ", 0.05], ["a", 0.1], [".", 0.09]];

test("los labios se cierran en cada m, aunque dure 23 ms", () => {
  const lips = lipsFrom(mama);
  for (const p of pieces(mama).filter((x) => x.lips)) assert.ok(lips.at((p.start + p.end) / 2).closed > 0.9);
});

test("entre dos m la boca se vuelve a abrir", () => {
  const m = lipsFrom(mama).at(0.17); // mitad de la vocal, contando el adelanto
  assert.ok(m.open * (1 - m.closed) > 0.4);
});

test("la o es redonda y la i es ancha", () => {
  const o = lipsFrom([["o", 0.1]]).at(0.05);
  const i = lipsFrom([["i", 0.1]]).at(0.05);
  assert.ok(o.round > 0.6 && o.wide < 0.3);
  assert.ok(i.wide > 0.8 && i.round < 0.1 && i.open < o.open);
});

test("una consonante de lengua hereda la vocal vecina", () => {
  const u = lipsFrom([["u", 0.08], ["n", 0.04], ["u", 0.08]]).at(0.1);
  const a = lipsFrom([["i", 0.08], ["n", 0.04], ["i", 0.08]]).at(0.1);
  assert.ok(u.round > a.round + 0.3);
});

test("la vocal acentuada abre más", () => {
  assert.ok(lipsFrom([["ˈ", 0.03], ["e", 0.1]]).at(0.07).open > lipsFrom([[" ", 0.03], ["e", 0.1]]).at(0.07).open);
});

test("un espacio corto no es pausa y uno largo sí", () => {
  const at = (d: number) => lipsFrom([["a", 0.1], [" ", d], ["a", 0.1]]).at(0.1 + d / 2).open;
  assert.ok(at(0.05) > 0.7);
  assert.ok(at(0.4) < 0.1);
});

test("sin saltos: ningún control cambia más de 0,35 en un cuadro de 60 por segundo", () => {
  const lips = lipsFrom(mama);
  for (let t = 0; t < lips.duration; t += 1 / 60) {
    const a = lips.at(t), b = lips.at(t + 1 / 60);
    for (const k of ["open", "wide", "round"] as const) assert.ok(Math.abs(a[k] - b[k]) < 0.35, `${k} en ${t}`);
  }
});

test("termina en reposo y aguanta sonidos desconocidos", () => {
  assert.ok(lipsFrom(mama).at(9).open < 0.1);
  assert.ok(Number.isFinite(lipsFrom([["ʘ", 0.05]]).at(0.02).open));
  assert.equal(lipsFrom([]).at(0).open, 0);
});
