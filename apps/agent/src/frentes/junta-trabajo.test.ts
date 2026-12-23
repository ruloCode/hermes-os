import assert from "node:assert/strict";
import { test } from "node:test";
import { puntosDelActa, slugCambio, validarCambios } from "@hermes/shared";

const acta = {
  outcomes: {
    decisions: [{ text: "El cobro sale en enero" }],
    commitments: [
      { who: "Lina", what: "ajustar el cobro" },
      { who: "Pedro", what: "mandar los datos" },
    ],
    questions: ["¿Qué sede va primero?"],
    risks: [],
    people: [],
  },
  actionables: [],
};
const puntos = puntosDelActa(acta, { name: "Lina" });
const ctx = { puntos, repos: ["tienda"], abiertos: [{ repo: "tienda", cambio: "cobro-en-linea" }] };
const base = { tipo: "nueva" as const, repo: "tienda", cambio: "avisos", titulo: "Avisos", que: "x", citas: ["C1"] };

test("los compromisos de otros quedan marcados", () => {
  assert.deepEqual(puntos.map((p) => [p.ref, p.deOtro]), [["D1", false], ["C1", false], ["C2", true], ["Q1", false]]);
});

test("sin cita válida se descarta; lo de otro y las preguntas no originan trabajo", () => {
  assert.equal(validarCambios([{ ...base, citas: [] }, { ...base, citas: ["C9"] }, { ...base, citas: ["C2"] }, { ...base, citas: ["Q1"] }], ctx).length, 0);
});

test("lo que ya está abierto se amplía aunque el modelo diga que es nuevo, y al revés", () => {
  const [a, b] = validarCambios([{ ...base, cambio: "Cobro-en-linea" }, { ...base, tipo: "amplia", cambio: "no-existe" }], ctx);
  assert.deepEqual([a.tipo, a.cambio], ["amplia", "cobro-en-linea"]);
  assert.equal(b.tipo, "nueva");
});

test("repo desconocido fuera, repetidos se unen y el nombre nunca es una ruta", () => {
  const r = validarCambios([{ ...base, repo: "otro" }, base, { ...base, citas: ["D1"] }, { ...base, cambio: "../../etc/x" }], ctx);
  assert.deepEqual(r.map((x) => x.cambio), ["avisos", "etc-x"]);
  assert.deepEqual(r[0].citas, ["C1", "D1"]);
  assert.equal(slugCambio("Autorización: Ñame & más"), "autorizacion-name-mas");
});
