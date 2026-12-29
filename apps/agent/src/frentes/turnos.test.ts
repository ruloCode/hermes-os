import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { COLA_MAX, TURNO_VACIO, aplicarEvento, pareceIngles, recortarProceso, type EventoTurno, type MensajeEnCola, type TurnoVivo } from "@hermes/shared";
import { ideasEnEspanol } from "./ideas.js";
import { crearTurnos, type FinTurno } from "./turnos.js";

const dir = mkdtempSync(join(tmpdir(), "hermes-turnos-"));
after(() => rmSync(dir, { recursive: true, force: true }));
let n = 0;
const msg = (texto: string): MensajeEnCola => ({ id: `mensaje-${++n}`, texto, adjuntos: [], ts: "2026-01-01T00:00:00Z" });
const respiro = () => new Promise((r) => setTimeout(r, 5));

/** Un agente que responde cuando el test lo dice. */
function banco(archivo = join(dir, `${++n}.json`)) {
  const corridos: string[] = [];
  const guardados: { t: TurnoVivo; fin: FinTurno }[] = [];
  let soltar: { bien: () => void; mal: (e: Error) => void } | null = null;
  const turnos = crearTurnos({
    archivo,
    guardar: async (_f, t, fin) => void guardados.push({ t, fin }),
    correr: (_f, m, emitir, signal) =>
      new Promise((bien, mal) => {
        corridos.push(m.texto);
        emitir({ k: "texto", d: `eco ${m.texto}` });
        soltar = { bien, mal };
        signal.addEventListener("abort", () => mal(new Error("cortado")));
      }),
  });
  return { turnos, corridos, guardados, archivo, termina: async () => (soltar?.bien(), await respiro()), falla: async () => (soltar?.mal(new Error("sin red")), await respiro()) };
}

describe("razonamiento en español", () => {
  it("cambia en su lugar solo las ideas en inglés", async () => {
    let e = { turno: { ...msg("a"), respuesta: "", proceso: [], imagenes: [] } as TurnoVivo, cola: [] as MensajeEnCola[] };
    const i = ideasEnEspanol((ev) => (e = aplicarEvento(e, ev) as typeof e), new AbortController().signal, async (t) => `ES(${t.length})`);
    i.emitir({ k: "idea", d: "I'm going to read ", nueva: true });
    i.emitir({ k: "idea", d: "the file.", nueva: false });
    i.emitir({ k: "paso", name: "Read" });
    i.emitir({ k: "idea", d: "Ya tengo el dato y voy a responder.", nueva: true });
    i.emitir({ k: "idea", d: "Now I check the total for the user.", nueva: true });
    i.emitir({ k: "texto", d: "hola" });
    await i.terminar();
    assert.deepEqual(e.turno.proceso, [{ t: "idea", texto: "ES(27)" }, { t: "paso", name: "Read" }, { t: "idea", texto: "Ya tengo el dato y voy a responder." }, { t: "idea", texto: "ES(35)" }]);
  });

  it("si la traducción falla o tarda, la respuesta sigue", async () => {
    for (const traducir of [async () => Promise.reject(new Error("sin red")), () => new Promise<string>(() => undefined)]) {
      const i = ideasEnEspanol(() => undefined, new AbortController().signal, traducir);
      i.emitir({ k: "idea", d: "I'm checking the file for the user.", nueva: true });
      await i.terminar(10);
    }
    assert.equal(pareceIngles("Reviso el README and the docs de la carpeta para el dueño"), false);
  });
});

describe("turnos y cola", () => {
  it("lo que llega mientras responde espera y sale en orden", async () => {
    const b = banco();
    for (const t of ["a", "b", "c"]) assert.equal(b.turnos.enviar("f", msg(t)), null);
    assert.deepEqual(b.corridos, ["a"]);
    assert.deepEqual(b.turnos.estados().f.cola.map((m) => m.texto), ["b", "c"]);
    await b.termina();
    await b.termina();
    await b.termina();
    assert.deepEqual(b.corridos, ["a", "b", "c"]);
    assert.deepEqual(b.guardados.map((g) => g.t.respuesta), ["eco a", "eco b", "eco c"]);
    assert.deepEqual(b.turnos.estados(), {});
  });

  it("detener conserva lo dicho y deja la cola en pausa; seguir la retoma", async () => {
    const b = banco();
    b.turnos.enviar("f", msg("a"));
    b.turnos.enviar("f", msg("b"));
    assert.equal(b.turnos.detener("f"), true);
    await respiro();
    assert.deepEqual(b.guardados.map((g) => [g.t.respuesta, g.fin.detenido]), [["eco a", true]]);
    assert.deepEqual(b.corridos, ["a"]);
    // Escribir algo nuevo va primero; la cola sigue detrás.
    b.turnos.enviar("f", msg("nuevo"));
    await b.termina();
    assert.deepEqual(b.corridos, ["a", "nuevo", "b"]);
  });

  it("adelantar corta lo que corre y empieza ese", async () => {
    const b = banco();
    const c = msg("c");
    for (const m of [msg("a"), msg("b"), c]) b.turnos.enviar("f", m);
    assert.equal(b.turnos.adelantar("f", c.id), true);
    await respiro();
    assert.deepEqual(b.corridos, ["a", "c"]);
    assert.deepEqual(b.turnos.estados().f.cola.map((m) => m.texto), ["b"]);
  });

  it("un fallo no sigue con la cola, se puede reintentar y no se pierde", async () => {
    const b = banco();
    b.turnos.enviar("f", msg("a"));
    b.turnos.enviar("f", msg("b"));
    await b.falla();
    assert.equal(b.turnos.estados().f.turno?.error, "sin red");
    assert.deepEqual(b.corridos, ["a"]);
    assert.equal(b.turnos.reintentar("f"), true);
    await b.falla();
    // Sigue con otra cosa: la pregunta sin respuesta queda en la conversación.
    b.turnos.seguir("f");
    await respiro();
    assert.deepEqual(b.guardados.map((g) => [g.t.texto, g.t.error]), [["a", "sin red"]]);
    assert.deepEqual(b.corridos, ["a", "a", "b"]);
  });

  it("no repite un mensaje, tiene tope y devuelve lo que se quita", () => {
    const b = banco();
    const a = msg("a");
    b.turnos.enviar("f", a);
    assert.equal(b.turnos.enviar("f", a), null);
    assert.equal(b.turnos.estados().f.cola.length, 0);
    const x = msg("x");
    b.turnos.enviar("f", x);
    for (let i = 1; i < COLA_MAX; i++) assert.equal(b.turnos.enviar("f", msg("m")), null);
    assert.match(b.turnos.enviar("f", msg("de más")) ?? "", /en cola/);
    assert.equal(b.turnos.quitar("f", x.id)?.texto, "x");
    assert.equal(b.turnos.quitar("f", x.id), null);
  });

  it("tras reiniciar vuelve en pausa, con lo que estaba en curso primero", async () => {
    const b = banco();
    b.turnos.enviar("f", msg("a"));
    b.turnos.enviar("f", msg("b"));
    const otra = banco(b.archivo);
    await respiro();
    assert.deepEqual(otra.corridos, []);
    assert.equal(otra.turnos.estados().f.turno, null);
    assert.deepEqual(otra.turnos.estados().f.cola.map((m) => m.texto), ["a", "b"]);
    assert.equal(otra.turnos.seguir("f"), true);
    assert.deepEqual(otra.corridos, ["a"]);
  });

  it("un mensaje del teléfono lo sigue siendo tras fallar, reintentar o reiniciar", async () => {
    const b = banco();
    b.turnos.enviar("f", { ...msg("a"), desde: "telefono" });
    b.turnos.enviar("f", { ...msg("b"), desde: "telefono-finanzas" });
    await b.falla();
    b.turnos.reintentar("f");
    assert.equal(b.turnos.estados().f.turno?.desde, "telefono");
    assert.deepEqual(banco(b.archivo).turnos.estados().f.cola.map((m) => m.desde), ["telefono", "telefono-finanzas"]);
  });

  it("quien se conecta tarde llega al mismo estado que quien oyó todo", () => {
    const b = banco();
    let visto = TURNO_VACIO;
    b.turnos.oir((_f, ev) => (visto = aplicarEvento(visto, ev)));
    b.turnos.enviar("f", msg("a"));
    b.turnos.enviar("f", msg("b"));
    assert.deepEqual(visto, b.turnos.estados().f);
  });
});

describe("razonamiento", () => {
  it("junta los trozos de una idea y respeta el orden con los pasos", () => {
    const evs: EventoTurno[] = [
      { k: "estado", estado: { turno: { ...msg("a"), respuesta: "", proceso: [], imagenes: [] }, cola: [] } },
      { k: "idea", d: "Voy a ", nueva: true },
      { k: "idea", d: "mirar.", nueva: false },
      { k: "paso", name: "Read", target: "x.md" },
      { k: "idea", d: "Listo.", nueva: true },
    ];
    const p = evs.reduce(aplicarEvento, TURNO_VACIO).turno!.proceso;
    assert.deepEqual(p, [{ t: "idea", texto: "Voy a mirar." }, { t: "paso", name: "Read", target: "x.md" }, { t: "idea", texto: "Listo." }]);
    assert.deepEqual(recortarProceso(p, 4), [{ t: "idea", texto: "Voy …" }, { t: "paso", name: "Read", target: "x.md" }]);
  });
});
