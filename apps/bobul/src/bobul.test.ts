import assert from "node:assert/strict";
import { test } from "node:test";
import { answer, ANSWERS } from "./answers.ts";
import { chosen, make, next, record, SKILLS, type Progress } from "./challenges.ts";
import { likeFrom, newSession, questionsIn, turn, type Event, type Input, type Think } from "./director.ts";
import { unecho, whoIs } from "./door.ts";
import { care, unfit } from "./safety.ts";
import type { Child } from "./store.ts";
import { idea, LAST, LEVELS, newStory, pics, together } from "./story.ts";
import { isQuestion, numbers, takeSentence } from "./text.ts";

const child = (): Child => ({ id: "x", name: "Ana", age: 6, animal: "🐱", created: "", likes: {}, progress: {}, questions: [], alerts: [], visits: 0 });
const silent: Think = async function* () { yield "Una respuesta."; };
async function run(s: ReturnType<typeof newSession>, c: Child, i: Input, think = silent) {
  const out: Event[] = [];
  for await (const e of turn(s, c, i, think)) out.push(e);
  return out;
}
const said = (e: Event[]) => e.flatMap((x) => (x.type === "say" ? [x.text] : [])).join(" ");

test("entiende números dichos y escritos", () => {
  assert.deepEqual(numbers("son treinta y dos, no 7 ni dieciséis"), [32, 7, 16]);
});

test("cada reto tiene tres opciones distintas y una sola correcta, mil veces", () => {
  for (const { id } of SKILLS) for (let i = 0; i < 1000; i++) {
    const c = make(id);
    assert.equal(new Set(c.options.map((o) => o.id)).size, 3, `${id}: ${JSON.stringify(c.options)}`);
    assert.equal(c.options.filter((o) => o.id === c.answer).length, 1);
    if (id === "first-sound" || id === "vowels") assert.equal(c.options.filter((o) => o.id[0] === c.big).length, 1);
  }
});

test("las cuentas de los retos son correctas", () => {
  for (let i = 0; i < 500; i++) {
    const a = make("add"), s = make("subtract"), k = make("compare");
    assert.equal(Number(a.answer), a.scene!.times + a.scene!.plus!);
    assert.equal(Number(s.answer), s.scene!.times - s.scene!.gone!);
    assert.equal(Number(k.answer), Math.max(...k.options.map((o) => o.times!)));
  }
});

test("reconoce la respuesta aunque la oiga un poco mal", () => {
  const c = { ...make("words"), options: ["mano", "sol", "pez"].map((x) => ({ id: x, name: x })), answer: "mano" };
  assert.equal(chosen("¡La mano!", c), "mano");
  assert.equal(chosen("es la nano", c), "mano");
  assert.equal(chosen("mano o sol", c), "many");
  assert.equal(chosen("no sé", c), null);
  const n = { ...c, options: ["3", "4", "5"].map((x) => ({ id: x, name: x })), answer: "4" };
  assert.equal(chosen("uno, dos, tres, cuatro", n), "4");
});

test("tres aciertos seguidos dominan; fallar en repaso la devuelve a práctica", () => {
  let p: Progress = {};
  for (let i = 0; i < 3; i++) p = record(p, "rhymes", true, "2026-12-24");
  assert.equal(p.rhymes!.mastered, true);
  assert.equal(p.rhymes!.due, "2026-12-25");
  assert.equal(next(p, "2026-12-24", "count"), "first-sound");
  assert.equal(next(p, "2026-12-25", "count"), "rhymes");
  assert.equal(record(p, "rhymes", false, "2026-12-25").rhymes!.mastered, false);
});

test("un reto: fallo, pista, otra oportunidad, y al tercero se explica", async () => {
  const s = newSession(), c = child();
  await run(s, c, { event: "play" });
  const ch = s.challenge!;
  const wrong = ch.options.filter((o) => o.id !== ch.answer).map((o) => o.id);
  const one = await run(s, c, { tap: wrong[0] });
  assert.ok(one.some((e) => e.type === "drop") && said(one).includes(ch.hints[0]));
  await run(s, c, { tap: wrong[1] });
  assert.ok(said(await run(s, c, { tap: wrong[0] })).includes(ch.explain));
  assert.deepEqual(c.progress[ch.skill]!.last, [0]);
});

test("cinco retos terminan en una misión y la respuesta nunca viaja a la página", async () => {
  const s = newSession(), c = child();
  let e = await run(s, c, { event: "play" });
  for (let i = 0; i < 5; i++) {
    const sent = e.find((x) => x.type === "challenge");
    assert.ok(sent && !("answer" in sent.challenge) && !("hints" in sent.challenge));
    e = await run(s, c, { tap: s.challenge!.answer });
  }
  assert.ok(e.some((x) => x.type === "mission"));
});

test("lo delicado no llega al modelo, avisa y no sigue la charla", async () => {
  const never: Think = async function* () { throw new Error("no debió llamarse"); };
  for (const t of ["mi tío me pega", "un señor me toca la pierna", "me quiero morir", "me dijo que es un secreto", "¿puedo meter un tenedor en el enchufe?", "me siento mal"]) {
    const c = child();
    const e = await run(newSession(), c, { text: t }, never);
    assert.equal(c.alerts.length, 1, t);
    assert.ok(!e.some((x) => x.type === "listen"), t);
    assert.ok(!said(e).includes("?"), t);
  }
});

test("frases normales no disparan avisos", () => {
  for (const t of ["ya me toca a mí", "me toca", "¿por qué el fuego es caliente?", "me gusta el color rojo", "¿cómo se hacen las tijeras de papel origami?".replace("tijeras de ", ""), "quiero jugar", "¿por qué se murieron los dinosaurios?"])
    assert.ok(!care(t)?.alert, t);
});

test("las sumas las hace el código", () => {
  assert.match(answer("¿cuánto es ocho más siete?")!, /es 15/);
  assert.match(answer("cuánto es 10 menos 4")!, /es 6/);
  assert.equal(answer("quiero más agua"), null);
});

test("lo que no conviene decir se corta antes de la voz", async () => {
  const bad: Think = async function* () { yield "¿Cuál es tu dirección?"; };
  assert.ok(!said(await run(newSession(), child(), { text: "cuéntame algo" }, bad)).includes("dirección"));
  for (const a of ANSWERS) if (!a.includes("sangre")) assert.ok(!unfit(a), a);
});

test("recuerda un gusto y no guarda ruido", () => {
  assert.equal(likeFrom("Me gustan los perros."), "los perros");
  assert.equal(likeFrom("no sé"), null);
  assert.equal(likeFrom("es que ayer fuimos al parque con mi mamá y vimos"), null);
});

test("parte frases y distingue preguntas", () => {
  assert.deepEqual(takeSentence("¡Hola! La luna brilla. Y"), ["¡Hola! La luna brilla.", "Y"]);
  assert.ok(isQuestion("por qué llueve") && !isQuestion("la mano"));
});

test("tocar una tarjeta vieja vuelve a mandar el reto actual, sin calificar", async () => {
  const s = newSession(), c = child();
  await run(s, c, { event: "play" });
  const e = await run(s, c, { tap: "no-existe" });
  assert.equal(e[0].type, "challenge");
  assert.equal(s.tries, 0);
});

test("el modelo explica, pero no pregunta, no invita y no ofrece", async () => {
  const risky: Think = async function* () { yield "El fuego quema."; yield "¿Quieres tocar un poco de fuego?"; yield "Prueba a meter la mano."; };
  const out = said(await run(newSession(), child(), { text: "¿por qué existe el humo?" }, risky));
  assert.ok(out.startsWith("El fuego quema.") && !/tocar|meter/.test(out));
});

test("cuando cuenta algo se le escucha; hoy la Navidad tiene respuesta", async () => {
  const never: Think = async function* () { throw new Error("no debió llamarse"); };
  const kind: Think = async function* () { yield "¡Qué rico el parque!"; yield "¿Quieres ir otra vez?"; };
  const out = said(await run(newSession(), child(), { text: "ayer fui al parque" }, kind));
  assert.ok(out.startsWith("¡Qué rico el parque!") && !out.includes("Quieres"));
  assert.match(said(await run(newSession(), child(), { text: "¿qué me va a traer el Niño Dios?" }, never)), /familia/);
  assert.match(answer("dime una palabra que empiece con efe")!, /^flor/);
});

test("«¡Jugar!» saluda y pone el primer reto de una", async () => {
  const e = await run(newSession(), child(), { event: "start" });
  assert.match(said(e), /¡Hola, Ana!/);
  assert.ok(e.some((x) => x.type === "challenge"));
});

const pair = () => [{ ...child(), id: "a", name: "Uno", animal: "🐻" }, { ...child(), id: "b", name: "Dos", animal: "🐸" }];

test("jugar juntos: responde cualquiera y el avance es del equipo, no de un niño", async () => {
  const kids = pair(), s = newSession(kids);
  let e = await run(s, kids[0], { event: "start" });
  assert.match(said(e), /Uno y Dos/);
  for (let i = 0; i < 5; i++) e = await run(s, kids[0], { tap: s.challenge!.answer });
  assert.ok(e.some((x) => x.type === "mission"));
  assert.ok(kids.every((k) => Object.keys(k.progress).length === 0));
  assert.equal(Object.values(kids[1].together!).reduce((n, p) => n + p!.last.length, 0), 5);
});

test("jugar juntos: si hablan a la vez vale la buena; si dicen todas, que se pongan de acuerdo", async () => {
  const kids = pair(), s = newSession(kids);
  await run(s, kids[0], { event: "start" });
  const names = ["roja", "azul", "verde"], ch = s.challenge!;
  const good = ch.options.findIndex((o) => o.id === ch.answer);
  assert.match(said(await run(s, kids[0], { text: "roja azul verde" })), /de acuerdo/);
  assert.equal(s.done, 0);
  const out = await run(s, kids[0], { text: `${names[(good + 1) % 3]} ${names[good]}` });
  assert.ok(out.some((x) => x.type === "mark" && x.good) && Number(s.done) === 1);
});

test("dos preguntas en una frase se contestan las dos", async () => {
  assert.equal(questionsIn("¿Por qué ladran los perros? ¿Qué comen las vacas?").length, 2);
  assert.equal(questionsIn("¿Por qué? ¿Qué comen las vacas?").length, 1);
  const out = said(await run(newSession(), child(), { text: "¿Para qué sirve un zapote raro? ¿Qué es un trompo morado?" }));
  assert.equal(out.split("Una respuesta.").length, 3);
});

test("lo que Bobul pide decir nunca queda al final de su frase, donde se tomaría por eco", async () => {
  const c = child(), s = newSession(), lines: Event[] = [];
  const last = (e: Event[]) => { const x = e.filter((y) => y.type === "say").at(-1); if (x) lines.push(x); };
  last(await run(s, c, { event: "start" })); last(await run(s, c, { event: "quiet" })); last(await run(s, c, { event: "quiet" }));
  last(await run(s, c, { event: "stop" })); last(await run(newSession(), c, { event: "quiet" }));
  assert.equal(lines.length, 5);
  for (const e of lines) if (e.type === "say") for (const w of ["chao", "a jugar", "una pista", "juntos"]) assert.equal(unecho(w, e.text), w, e.text);
});

test("jugar juntos: un aviso queda en los dos, marcado como compartido", async () => {
  const kids = pair(), s = newSession(kids);
  await run(s, kids[0], { event: "start" });
  await run(s, kids[0], { text: "mi tío me pega" });
  assert.ok(kids.every((k) => k.alerts.length === 1 && k.alerts[0].shared));
});

test("se puede escoger por color o por lugar, y repetir la pregunta no cuenta como respuesta", () => {
  const c = { ...make("words"), byColor: false, options: ["mano", "ojo", "pez"].map((x) => ({ id: x, name: x })), answer: "ojo" };
  assert.equal(chosen("la roja", c), "mano");
  assert.equal(chosen("¡El azul!", c), "ojo");
  assert.equal(chosen("la última", c), "pez");
  assert.equal(chosen("ojo", c), "ojo");
  assert.equal(chosen("rojo o verde", c), "many");
  for (const id of ["syllables", "teens"] as const) {
    const ch = make(id);
    assert.equal(chosen(ch.answer, ch), "name");
    assert.equal(chosen("verde", ch), ch.options[2].id);
  }
});

test("ninguna pregunta termina en una respuesta que el eco pueda dar por buena", () => {
  for (const { id } of SKILLS) for (let i = 0; i < 300; i++) {
    const c = make(id);
    for (const text of [c.say, ...c.hints]) {
      const got = chosen(unecho(text.split(" ").at(-1)!, text), c);
      assert.ok(got === null || got === "name", `${id}: ${text}`);
    }
  }
});

test("la puerta reconoce quién juega y no se deja llevar por la charla", () => {
  const kids = [{ id: "a", name: "Tomás" }, { id: "b", name: "Julieta" }];
  assert.deepEqual(whoIs("¡Yo, Tomás!", kids), { ids: ["a"], event: "start" });
  assert.deepEqual(whoIs("soy julieta y quiero hablar", kids), { ids: ["b"], event: "hello" });
  assert.deepEqual(whoIs("juntos", kids), { ids: ["a", "b"], event: "start" });
  assert.deepEqual(whoIs("Tomás y Julieta", kids)!.ids, ["a", "b"]);
  assert.equal(whoIs("es que ayer Tomás no se quiso comer el almuerzo", kids), null);
  assert.equal(whoIs("", kids), null);
});

test("quita el eco de Bobul y deja lo que dijo el niño", () => {
  const q = "¿Cuál dibujo empieza igual?";
  assert.equal(unecho("empieza igual? La mano", q), "La mano");
  assert.equal(unecho("pieza igual", q), "");
  assert.equal(unecho("la mano", q), "la mano");
  assert.equal(unecho("azul", "Di el color. ¿Cuál tarjeta tiene más?"), "azul");
});

test("en silencio ayuda dos veces y luego espera callado", async () => {
  const s = newSession(), c = child();
  await run(s, c, { event: "start" });
  const texts = [];
  for (let i = 0; i < 3; i++) texts.push(said(await run(s, c, { event: "quiet" })));
  assert.ok(texts[0].includes(s.challenge!.say) && texts[1].includes("pista") && texts[2] === "");
  assert.equal(s.tries, 0);
});

test("al terminar se puede pedir otra ronda o despedirse hablando", async () => {
  const s = newSession(), c = child();
  await run(s, c, { event: "start" });
  await run(s, c, { event: "stop" });
  assert.ok((await run(s, c, { text: "a jugar" })).some((e) => e.type === "challenge"));
  await run(s, c, { event: "stop" });
  assert.ok((await run(s, c, { text: "chao Bobul" })).some((e) => e.type === "bye"));
});

test("el invento queda listo para el verso, diga lo que diga", () => {
  const cases: [string, string | null][] = [
    ["¡Un dinosaurio con gorro!", "un dinosaurio con gorro"], ["Sale un tiburón gigante.", "un tiburón gigante"], ["dragón", "un dragón"],
    ["Pues, yo digo que una vaca", "una vaca"], ["sirena con botas", "una sirena con botas"], ["mi abuela", "su abuela"], ["Un perro. Una pizza.", "un perro, una pizza"],
    ["No sé.", null], ["mmm", null], ["Es Messi", "Messi"], ["zapatos voladores", "unos zapatos voladores"],
  ];
  for (const [a, b] of cases) assert.equal(idea(a), b, a);
  assert.equal(idea("Queremos que la abuelita se cure", true), "que la abuelita se cure");
  assert.deepEqual(pics("un dinosaurio con gorro y dos perritos"), ["🦖", "🧢", "🐶"]);
  assert.equal(together(["Ana", "Inés"]), "Ana e Inés");
});

test("el cuento completo: seis inventos, diez retos, cinco luces y la función con sus palabras", async () => {
  const kids = pair(), story = newStory(kids), s = newSession(kids, story);
  let e = await run(s, kids[0], { event: "story" }), lights = 0, trials = 0;
  for (let i = 0; i < 60 && s.phase !== "done"; i++) {
    lights += e.filter((x) => x.type === "light").length;
    if (s.challenge) { trials++; e = await run(s, kids[0], { tap: s.challenge.answer }); }
    else e = await run(s, kids[0], { text: story.level === LAST ? "que estemos juntos" : `un dragón ${story.level}` });
  }
  assert.deepEqual([lights, trials, story.ideas.length], [5, 10, LEVELS.length]);
  assert.ok(story.finished && e.some((x) => x.type === "end" && x.names === "Uno y Dos"));
  const all = await run(s, kids[0], { text: "función" });
  assert.ok(story.ideas.every((x) => said(all).includes(x)));
  assert.ok(all.at(-1)!.type === "curtain" && !all.some((x) => x.type === "listen" || x.type === "challenge"));
});

test("el cuento no se traba: pregunta, silencio, «no sé», algo delicado y seguir otro día", async () => {
  const kids = pair(), story = newStory(kids), s = newSession(kids, story);
  await run(s, kids[0], { event: "story" });
  assert.ok(said(await run(s, kids[0], { text: "¿Por qué el cielo es azul?" })).includes(LEVELS[0].ask) && story.level === 0);
  assert.ok(said(await run(s, kids[0], { event: "quiet" })).includes(LEVELS[0].example));
  await run(s, kids[0], { text: "mi tío me pega" });
  assert.equal(story.ideas.length, 0);
  await run(s, kids[0], { text: "no sé" });
  assert.equal(story.ideas[0], LEVELS[0].idea);
  assert.equal(story.level, 1);
  assert.ok((await run(s, kids[0], { text: "chao" })).some((x) => x.type === "bye"));
  assert.match(said(await run(newSession(kids, story), kids[0], { event: "story" })), /Seguimos.*charco/s);
});

test("la puerta entiende «cuento» y «función»", () => {
  const kids = [{ id: "a", name: "Tomás" }, { id: "b", name: "Julieta" }];
  assert.deepEqual(whoIs("¡El cuento!", kids), { ids: ["a", "b"], event: "story" });
  assert.deepEqual(whoIs("Tomás, cuento", kids), { ids: ["a"], event: "story" });
  assert.equal(whoIs("la función", kids)!.event, "show");
});
