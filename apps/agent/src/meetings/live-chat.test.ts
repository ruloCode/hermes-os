import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import {
  applyJuntaChat,
  juntaClock,
  parseJuntaClock,
  segmentAt,
  transcriptText,
  type JuntaChatEvent,
  type JuntaChatMessage,
  type LiveSegment,
} from "@hermes/shared";
import { readJuntaChat, writeJuntaChat } from "./chat-store.js";
import { CHAT_MAX_PENDING, isLimitReply, LiveChat } from "./live-chat.js";
import type { FastEngine, FastGenRequest } from "./live-copilot.js";

const seg = (id: string, speaker: string, startMs: number, text: string, final = true): LiveSegment =>
  ({ id, speaker, startMs, endMs: startMs + 2_000, text, final }) as LiveSegment;
const names = (l: string) => ({ A: "Ana", B: "Beto" })[l] ?? "?";
const tick = () => new Promise((r) => setTimeout(r, 5));

describe("copiar la junta", () => {
  const segments = [
    seg("1", "A", 0, "Hola."),
    seg("2", "A", 3_000, "Empecemos."),
    seg("3", "B", 600_000, "El pago va el viernes"),
    seg("4", "A", 3_700_000, "y entonces", false),
  ];

  it("junta lo seguido de la misma persona e incluye lo que aún se está diciendo", () => {
    const t = transcriptText({ segments, nameOf: names, title: "Pagos", project: "Tienda", date: "hoy" });
    assert.match(t, /^Pagos\nTienda, hoy\nHasta el minuto 1:01:42\n\n/);
    assert.match(t, /\[00:00\] Ana: Hola\. Empecemos\.\n\n\[10:00\] Beto: El pago va el viernes\n\n\[1:01:40\] Ana: y entonces\n$/);
  });

  it("recorta a lo último y dice desde dónde", () => {
    const t = transcriptText({ segments, nameOf: names, sinceMs: 590_000 });
    assert.doesNotMatch(t, /Empecemos/);
    assert.match(t, /^Del minuto 09:50 al 1:01:42/);
  });

  it("sin nada dicho no hay texto", () => {
    assert.equal(transcriptText({ segments: [seg("1", "A", 0, "  ")], nameOf: names }), "");
  });
});

describe("minutos citados", () => {
  it("ida y vuelta, y rechaza lo que no es una hora", () => {
    for (const ms of [0, 61_000, 754_000, 3_723_000]) assert.equal(parseJuntaClock(`[${juntaClock(ms)}]`), ms);
    for (const no of ["12:75", "1:75:00", "hola", "2026"]) assert.equal(parseJuntaClock(no), null);
  });

  it("apunta a la línea que sonaba, y a ninguna fuera de lo transcrito", () => {
    const s = [seg("1", "A", 1_000, "uno"), seg("2", "B", 10_400, "dos")];
    assert.equal(segmentAt(s, 5_000)?.id, "1");
    assert.equal(segmentAt(s, 10_000)?.id, "2"); // la cita no trae décimas
    assert.equal(segmentAt(s, 3_599_000), null);
    assert.equal(segmentAt([], 0), null);
  });
});

/** Motor de mentira: guarda los pedidos y deja mover la sesión a mano. */
class Engine implements FastEngine {
  reqs: FastGenRequest[] = [];
  prompts: string[] = [];
  cancelled: string[] = [];
  destroyed = false;
  session = 1;
  generate(req: FastGenRequest) {
    this.reqs.push(req);
    this.prompts.push(req.promptFor ? req.promptFor(this) : req.prompt);
  }
  epoch() {
    return this.session;
  }
  cancel(id: string) {
    this.cancelled.push(id);
  }
  destroy() {
    this.destroyed = true;
  }
}

function setup(segments: LiveSegment[], engine: Engine | null = new Engine()) {
  const events: JuntaChatEvent[] = [];
  const who: Record<string, string> = { A: "Ana", B: "Beto" };
  const chat = new LiveChat({
    engine: Promise.resolve(engine),
    startedAt: Date.now() - 60_000,
    segments: () => segments,
    nameOf: (l) => who[l] ?? "?",
    knowledge: async () => "",
    emit: (e) => events.push(e),
  });
  return { chat, events, engine: engine as Engine, who };
}
const answerOf = (c: LiveChat) => c.messages().at(-1)!;

describe("chat en vivo", () => {
  it("la primera lleva toda la junta y la segunda solo lo nuevo", async () => {
    const segments = [seg("1", "A", 0, "Lanzamos el lunes"), seg("2", "B", 5_000, "Falta prob", false)];
    const { chat, engine } = setup(segments);
    chat.ask("¿Cuándo?");
    await tick();
    assert.match(engine.prompts[0], /\[00:00\] Ana: Lanzamos el lunes/);
    assert.match(engine.prompts[0], /Falta prob \(en curso\)/);
    chat.onEngineEvent({ type: "done", id: answerOf(chat).id, trigger: "", manual: true, text: "El lunes [00:00].", elapsedMs: 1 });
    segments[1] = seg("2", "B", 5_000, "Falta probar pagos");
    chat.ask("¿Qué falta?", "Falta probar");
    await tick();
    assert.doesNotMatch(engine.prompts[1], /Lanzamos el lunes/);
    assert.match(engine.prompts[1], /Beto: Falta probar pagos/); // lo que iba a medias vuelve completo
    assert.match(engine.prompts[1], /sobre esto en concreto:\n"""\nFalta probar/);
  });

  it("si la sesión del modelo se reinicia, va todo otra vez con lo conversado", async () => {
    const { chat, engine } = setup([seg("1", "A", 0, "Lanzamos el lunes")]);
    chat.ask("¿Cuándo?");
    await tick();
    chat.onEngineEvent({ type: "done", id: answerOf(chat).id, trigger: "", manual: true, text: "El lunes.", elapsedMs: 1 });
    engine.session = 2;
    chat.ask("¿Seguro?");
    await tick();
    assert.match(engine.prompts[1], /Lanzamos el lunes/);
    assert.match(engine.prompts[1], /Tú: El lunes\./);
  });

  it("avisa si cambió el nombre de alguien", async () => {
    const { chat, engine, who } = setup([seg("1", "A", 0, "Hola")]);
    chat.ask("uno");
    await tick();
    who.A = "Andrea";
    chat.ask("dos");
    await tick();
    assert.match(engine.prompts[1], /A = Andrea/);
  });

  it("acumula lo que se escribe, para quien entra a mitad", async () => {
    const { chat, events } = setup([]);
    chat.ask("hola");
    await tick();
    const id = answerOf(chat).id;
    chat.onEngineEvent({ type: "delta", id, text: "Va " });
    chat.onEngineEvent({ type: "delta", id, text: "bien" });
    assert.equal(answerOf(chat).text, "Va bien");
    assert.equal(answerOf(chat).status, "writing");
    // Lo que recibe la pantalla da lo mismo que la foto.
    assert.deepEqual(events.reduce(applyJuntaChat, [] as JuntaChatMessage[]), chat.messages());
  });

  it("no acepta más de las que puede contestar, ni vacías", async () => {
    const { chat } = setup([]);
    for (let i = 0; i < CHAT_MAX_PENDING; i++) assert.equal(chat.ask(`p${i}`).ok, true);
    assert.equal(chat.ask("otra").ok, false);
    assert.equal(chat.ask("   ").ok, false);
  });

  it("detener conserva lo dicho y no se vuelve error", async () => {
    const { chat, engine } = setup([]);
    chat.ask("hola");
    await tick();
    const id = answerOf(chat).id;
    chat.onEngineEvent({ type: "delta", id, text: "A medias" });
    assert.equal(chat.stop(), true);
    chat.onEngineEvent({ type: "aborted", id });
    chat.onEngineEvent({ type: "delta", id, text: " tarde" });
    assert.deepEqual([answerOf(chat).text, answerOf(chat).status], ["A medias", "stopped"]);
    assert.deepEqual(engine.cancelled, [id]);
  });

  it("si el motor corta o no arranca, queda dicho en el mensaje", async () => {
    const a = setup([]);
    a.chat.ask("hola");
    await tick();
    a.chat.onEngineEvent({ type: "aborted", id: answerOf(a.chat).id });
    assert.equal(answerOf(a.chat).status, "error");
    const b = setup([], null);
    b.chat.ask("hola");
    await tick();
    assert.equal(answerOf(b.chat).status, "error");
    assert.ok(answerOf(b.chat).text);
  });

  it("al cerrar la junta apaga el motor y ya no acepta preguntas", async () => {
    const { chat, engine } = setup([]);
    chat.ask("hola");
    await tick();
    chat.close();
    assert.equal(engine.destroyed, true);
    assert.equal(answerOf(chat).status, "stopped");
    assert.equal(chat.ask("otra").ok, false);
  });

  it("distingue el aviso del límite de una respuesta que habla de límites", () => {
    assert.equal(isLimitReply("You've hit your session limit · resets 1:50pm (America/Bogota)"), true);
    assert.equal(isLimitReply("Acordaron un rate limit de 100 por minuto [02:10]."), false);
  });
});

describe("chat guardado", () => {
  let dir = "";
  const prev = process.env.HERMES_HOME;
  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "junta-chat-"));
    process.env.HERMES_HOME = dir;
  });
  after(async () => {
    if (prev === undefined) delete process.env.HERMES_HOME;
    else process.env.HERMES_HOME = prev;
    await rm(dir, { recursive: true, force: true });
  });

  it("vuelve igual, y lo que quedó a medias se guarda detenido", async () => {
    const at = "2026-01-01T00:00:00.000Z";
    await writeJuntaChat("2026-01-01-pagos", [
      { id: "1", role: "user", text: "hola", at },
      { id: "2", role: "hermes", text: "a med", at, status: "writing" },
    ]);
    const back = await readJuntaChat("2026-01-01-pagos");
    assert.equal(back[0].text, "hola");
    assert.equal(back[1].status, "stopped");
    assert.deepEqual(await readJuntaChat("nunca"), []);
    assert.deepEqual(await readJuntaChat("../../"), []);
  });
});
