/**
 * Decide qué hace Bobul en cada turno. El modelo solo conversa: no califica, no elige qué enseñar y no
 * ve lo delicado. Cada turno es una lista de eventos que la página va mostrando apenas llegan.
 */
import { answer } from "./answers.ts";
import { chosen, heardOptions, make, mission, next, record, type Challenge, type Progress, type SkillId } from "./challenges.ts";
import { care, FALLBACK, offers, unfit } from "./safety.ts";
import type { Child } from "./store.ts";
import { CHORUS, closing, idea, LAST, LEVELS, MORAL, pics, together, type Place, type Story } from "./story.ts";
import { isQuestion, norm } from "./text.ts";

export type Event =
  | { type: "say"; text: string; mood?: "happy" | "care" }
  | { type: "challenge"; challenge: Omit<Challenge, "answer" | "hints" | "explain">; n: number; of: number; turn?: Turn }
  | { type: "mark"; option: string; good: boolean }
  | { type: "drop"; option: string }
  | { type: "mission"; text: string; pics: string[] }
  | { type: "scene"; place: Place; who: string; lights: number; music?: boolean }
  | { type: "idea"; text: string; pics: string[] }
  | { type: "light"; n: number }
  | { type: "end"; names: string }
  /** Terminó la función: no se vuelve a escuchar. */
  | { type: "curtain" }
  | { type: "bye" }
  | { type: "listen" };
/** En «Jugar juntos», quiénes están respondiendo. */
export type Turn = { name: string; animal: string };
export type Input = { event: "hello" | "start" | "play" | "stop" | "quiet" | "story" | "show" } | { text: string } | { tap: string };
export type Msg = { role: "user" | "assistant"; content: string };
export type Think = (system: string, history: Msg[]) => AsyncIterable<string>;
export type Session = { history: Msg[]; challenge: Challenge | null; tries: number; done: number; last?: SkillId; asked?: string; started: number; shown?: Event; team?: Team; quiet: number; misses: number; over?: boolean; taught?: boolean; story?: Story; phase?: "invent" | "trial" | "done"; hits: number };
/** Dos niños a la vez: responde cualquiera. El avance es del equipo, porque no se sabe quién habló. */
export type Team = { kids: Child[]; progress: Progress };

const ROUND = 5;
const MAX_MS = 20 * 60_000;
const ASK: Record<string, string> = {
  animal: "¿Qué animal te gusta más?", juego: "¿A qué te gusta jugar?", comida: "¿Cuál es tu comida favorita?", color: "¿Cuál es tu color favorito?",
};
const FIRST = ["¡Eso! Escuchaste con mucha atención.", "¡Sí! Lo pensaste con calma.", "¡Muy bien! Te fijaste en todo.", "¡Correcto! Estás practicando mucho."];
const AGAIN = ["¡Lo lograste! Probaste otra vez, y salió.", "¡Eso es! No te rendiste.", "¡Sí! Buscaste otra manera, y funcionó."];
const MORE = ["¿Qué más quieres saber?", "¿Tienes otra pregunta?", "¿Tú ya lo sabías?", "¿Qué más te da curiosidad?"];
/** Si el modelo no tiene nada bueno que decir sobre lo que contó el niño. */
const LISTEN = ["¡Qué interesante!", "¡Ajá, ya te entiendo!", "Gracias por contarme."];
const GO_ON = ["Cuéntame más.", "Sigue, que te escucho.", "¿Y qué más?"];
const TRY = ["Casi. Vamos con una pista.", "Esa no es, pero vas bien. Mira.", "Todavía no. Probemos juntos."];

export const newSession = (team?: Child[], story?: Story): Session => ({
  history: [], challenge: null, tries: 0, done: 0, started: Date.now(), quiet: 0, misses: 0, hits: 0, ...(story && { story }),
  // La primera vez arrancan desde donde va el que lleva menos camino.
  ...(team && { team: { kids: team, progress: team[0].together ?? { ...[...team].sort((a, b) => mastered(a) - mastered(b))[0].progress } } }),
});
const mastered = (c: Child) => Object.values(c.progress).filter((p) => p?.mastered).length;
const day = () => new Date().toLocaleDateString("sv");
const pick = <T>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)];

export function systemPrompt(c: Child, all: Child[] = [c]): string {
  const who = all.map((k) => `${k.name}, de ${k.age} años`).join(", y ");
  const likes = all.flatMap((k) => Object.values(k.likes)).slice(0, 4).join(", ");
  return `Eres Bobul, un títere peludo, alegre y cariñoso que vive en un computador. Hablas en voz alta con ${who}.${likes ? ` Les gusta: ${likes}.` : ""}
Español de Colombia, palabras sencillas, frases cortas. ${all.length > 1 ? "Les hablas a los dos." : "Le hablas de tú."}
Si te preguntan algo: di la respuesta cierta y por qué pasa. Dos o tres frases, cada una de máximo doce palabras. Solo datos seguros; sin comparaciones.
Si te cuentan algo: una sola frase corta, con cariño, sobre eso mismo que contaron. Sin comparaciones y sin hablar de ti.
Nunca hagas preguntas, ni propongas actividades, ni ofrezcas mostrar algo. No repitas la pregunta. Sin emojis ni listas.
Si no estás completamente seguro, di solo: «No sé, preguntémosle a un adulto».

Ejemplos:
¿por qué flotan los barcos? → Flotan porque por dentro tienen mucho aire. El agua los empuja hacia arriba. Si se llenan de agua, se hunden.
¿quién es más rápido, un perro o un guepardo? → El guepardo. Es el animal más rápido corriendo en la tierra.
hoy monté en bicicleta → ¡Uy, qué emoción montar en bicicleta!
se me dañó mi carrito → Ay, qué pesar con tu carrito.
no me gusta la sopa → Te entiendo, hay sabores que no nos gustan.`;
}

/** Guarda un gusto corto; lo que no parece un gusto se ignora. */
export function likeFrom(text: string): string | null {
  const t = text.replace(/[¡!¿?.,]/g, " ").replace(/\s+/g, " ").trim()
    .replace(/^(pues|eh+|mmm+|a m[ií]|bueno|es que)\s+/i, "")
    .replace(/^(me gustan?( m[aá]s)?( jugar)?( a| con)?|mi \w+ favorit[oa] es|es)\s+/i, "").trim().toLowerCase();
  if (!t || t.split(" ").length > 5 || /\b(no|nada|se|sé)\b/.test(t) || unfit(t)) return null;
  return t;
}

function* ask(s: Session, c: Child, n = s.done + 1): Generator<Event> {
  const team = s.team;
  const turn: Turn | undefined = team && { name: "¡Los dos!", animal: team.kids.map((k) => k.animal).join("") };
  const progress = team ? team.progress : c.progress;
  const skill = s.story ? trial(progress, LEVELS[s.story.level].skills, s.last) : next(progress, day(), s.last);
  const ch = make(skill);
  s.challenge = ch; s.tries = 0; s.last = skill; s.over = false; s.misses = 0;
  const { answer: _a, hints: _h, explain: _e, ...open } = ch;
  s.shown = { type: "challenge", challenge: open, n, of: s.story ? TRIALS : ROUND, turn: s.story ? undefined : turn };
  yield s.shown;
  yield { type: "say", text: ch.say };
  // Una sola vez por partida: cómo se responde sin tocar nada.
  if (!s.taught && !ch.byColor && ch.skill !== "compare") yield { type: "say", text: team ? "Responda cualquiera de los dos. También sirve decir el color de la tarjeta." : "Dime la respuesta, o el color de la tarjeta." };
  s.taught = true;
  yield { type: "listen" };
}

// ── El cuento ────────────────────────────────────────────────────────────────
const TRIALS = 2;
/** El reto del nivel: primero lo que falta por dominar, y sin repetir el anterior. */
function trial(p: Progress, skills: SkillId[], last?: SkillId): SkillId {
  const fresh = skills.filter((k) => k !== last);
  return fresh.find((k) => !p[k]?.mastered) ?? pick(fresh);
}
function* enter(s: Session, c: Child, level: number): Generator<Event> {
  const st = s.story!, L = LEVELS[level];
  st.level = level; s.hits = 0; s.challenge = null;
  yield { type: "scene", place: L.place, who: L.who, lights: Math.max(0, level - 1) };
  for (const text of L.intro) yield { type: "say", text };
  if (level === LAST) return yield* trials(s, c);
  yield* invite(s);
}
function* invite(s: Session): Generator<Event> {
  s.phase = "invent";
  yield { type: "say", text: LEVELS[s.story!.level].ask };
  yield { type: "listen" };
}
function* trials(s: Session, c: Child): Generator<Event> {
  s.phase = "trial";
  yield { type: "say", text: LEVELS[s.story!.level].pre! };
  yield* ask(s, c, 1);
}
/** Un reto resuelto: falta otro, o se prende la luz y sigue la historia. */
function* advance(s: Session, c: Child): Generator<Event> {
  const st = s.story!, L = LEVELS[st.level];
  if (++s.hits < TRIALS) return yield* ask(s, c, s.hits + 1);
  yield { type: "scene", place: L.place, who: L.who, lights: st.level - 1 };
  yield { type: "light", n: st.level };
  yield { type: "say", text: L.win!, mood: "happy" };
  if (st.level === LAST) return yield* invite(s);
  yield { type: "say", text: CHORUS, mood: "happy" };
  yield* enter(s, c, st.level + 1);
}
function* invented(s: Session, c: Child, text: string | null): Generator<Event> {
  const st = s.story!, L = LEVELS[st.level], wish = st.level === LAST;
  const mine = text && !unfit(text) ? idea(text, wish) : null;
  const x = mine ?? L.idea;
  if (!mine) yield { type: "say", text: "Esta vez invento yo." };
  st.ideas[st.level] = x;
  yield { type: "idea", text: x, pics: pics(x) };
  yield { type: "say", text: L.use(x), mood: "happy" };
  if (wish) return yield* ending(s);
  if (L.skills.length) return yield* trials(s, c);
  yield { type: "say", text: CHORUS, mood: "happy" };
  yield* enter(s, c, st.level + 1);
}
function* curtain(st: Story): Generator<Event> {
  yield { type: "say", text: MORAL };
  yield { type: "say", text: closing(st.names), mood: "happy" };
  yield { type: "end", names: together(st.names) };
  yield { type: "say", text: `¡${together(st.names)}! ¡Feliz Navidad!`, mood: "happy" };
}
function* ending(s: Session): Generator<Event> {
  s.phase = "done"; s.challenge = null;
  s.story!.finished = new Date().toISOString();
  yield* curtain(s.story!);
  yield { type: "say", text: "Digan «función» para ver el cuento completo, o «chao» para terminar." };
  yield { type: "listen" };
}
/** La función para la familia: sin micrófono y sin modelo. Solo cuenta lo que ya está guardado. */
export function* show(st: Story): Generator<Event> {
  for (const [i, L] of LEVELS.entries()) {
    const x = st.ideas[i] ?? L.idea;
    yield { type: "scene", place: L.place, who: L.who, lights: Math.max(0, i - 1), music: true };
    for (const text of L.intro) yield { type: "say", text };
    const invention: Event[] = [{ type: "idea", text: x, pics: pics(x) }, { type: "say", text: L.use(x), mood: "happy" }];
    if (i < LAST) yield* invention;
    if (L.win) { yield { type: "light", n: i }; yield { type: "say", text: L.win, mood: "happy" }; }
    if (i === LAST) yield* invention;
    else yield { type: "say", text: CHORUS, mood: "happy" };
  }
  yield* curtain(st);
  yield { type: "curtain" };
}
async function* tell(s: Session, c: Child, text: string, think: Think): AsyncGenerator<Event> {
  const t = norm(text), st = s.story!;
  if (s.phase === "done") {
    if (/\b(funcion|completo|otra vez|verlo)\b/.test(t)) return yield* show(st);
    if (/\b(chao|adios|no|terminar)\b/.test(t)) { yield { type: "say", text: "¡Chao, escritores! ¡Qué cuento tan bonito!", mood: "happy" }; yield { type: "bye" }; return; }
    yield { type: "listen" };
    return;
  }
  if (/\?/.test(text) && isQuestion(text.replace(/[¿?]/g, ""))) { yield* talk(s, c, text, think); return yield* invite(s); }
  if (/\b(repite|que dijiste|no (escuche|entendi))\b/.test(t)) return yield* invite(s);
  if (idea(text, st.level === LAST) || /\b(no se|ni idea|inventa tu|tu)\b/.test(t) || text.split(" ").length > 12) {
    // Lo muy largo se resume con el modelo; si el resumen no usa sus palabras, no vale.
    let x: string | null = /^(no se|ni idea|inventa tu|no|tu)( .{0,12})?$/.test(t) ? null : text;
    if (x && x.split(" ").length > 12) x = await shorten(x, think);
    return yield* invented(s, c, x);
  }
  if (++s.misses % 2) yield { type: "say", text: `No entendí bien. ${LEVELS[st.level].ask}` };
  yield { type: "listen" };
}
async function shorten(text: string, think: Think): Promise<string | null> {
  let out = "";
  try {
    for await (const x of think("Resume lo que dice el niño en máximo ocho palabras, usando sus mismas palabras. Solo el resumen, empezando por «un», «una» o «que». Sin explicar.", [{ role: "user", content: text }])) { out = x; break; }
  } catch (e) { if ((e as Error).name === "AbortError") throw e; }
  const own = new Set(norm(text).split(" ")), got = norm(out).split(" ").filter((w) => w.length > 3);
  return got.length && out.split(" ").length <= 12 && got.filter((w) => own.has(w)).length >= got.length * 0.6 ? out : text.split(" ").slice(0, 9).join(" ");
}

function* finish(s: Session): Generator<Event> {
  const m = mission(s.last ?? "count");
  const late = Date.now() - s.started > MAX_MS;
  s.challenge = null; s.done = 0; s.over = true;
  yield { type: "mission", text: m.say, pics: m.pics };
  yield { type: "say", text: `¡Qué buen rato jugamos! Ahora una misión${s.team ? " para los dos" : ""}, lejos de la pantalla. ${m.say}`, mood: "happy" };
  yield { type: "say", text: late ? "Por hoy ya jugamos mucho. ¡Mañana seguimos!" : s.team ? "Digan «a jugar» para otra ronda, o «chao» para terminar." : "Di «a jugar» para otra ronda, o «chao» para terminar." };
}

function* judge(s: Session, c: Child, option: string): Generator<Event> {
  const ch = s.challenge!;
  if (!ch.options.some((o) => o.id === option)) {
    // La página quedó con las tarjetas de antes: se le manda el reto de ahora.
    if (s.shown) yield s.shown;
    yield { type: "say", text: ch.say };
    yield { type: "listen" };
    return;
  }
  const good = option === ch.answer;
  yield { type: "mark", option, good };
  if (good || s.tries >= 2) {
    if (s.team) {
      s.team.progress = record(s.team.progress, ch.skill, good && s.tries === 0, day());
      for (const k of s.team.kids) k.together = s.team.progress;
    } else c.progress = record(c.progress, ch.skill, good && s.tries === 0, day());
    s.done++;
    s.challenge = null;
    if (!good) yield { type: "mark", option: ch.answer, good: true };
    yield { type: "say", text: `${good ? pick(s.tries ? AGAIN : FIRST) : "Esta estaba difícil. Mira."} ${ch.explain}`, mood: good ? "happy" : undefined };
    if (s.story) return yield* advance(s, c);
    if (s.done >= ROUND || Date.now() - s.started > MAX_MS) yield* finish(s);
    else yield* ask(s, c);
    return;
  }
  yield { type: "drop", option };
  yield { type: "say", text: `${pick(TRY)} ${ch.hints[s.tries]}` };
  s.tries++;
  yield { type: "listen" };
}

/** Hablando a la vez, a veces llegan dos preguntas en una sola frase: se contestan las dos. */
export function questionsIn(text: string): string[] {
  const all = text.match(/[^¿?]+\?/g)?.map((q) => `¿${q.trim()}`).filter((q) => q.split(" ").length >= 3) ?? [];
  return all.length > 1 ? all.slice(0, 2) : [text];
}

async function* talk(s: Session, c: Child, text: string, think: Think): AsyncGenerator<Event> {
  const parts = questionsIn(text);
  let wondered = false;
  for (const [i, part] of parts.entries()) {
    if (i) yield { type: "say", text: "Y la otra pregunta." };
    wondered = yield* reply(s, c, part, think);
  }
  // Invitar a seguir cansa si es siempre: una vez sí y otra no.
  if (!s.challenge && wondered && s.history.length % 4 === 0) yield { type: "say", text: pick(MORE) };
}

/** Contesta una cosa. Devuelve si era una pregunta. */
async function* reply(s: Session, c: Child, text: string, think: Think): AsyncGenerator<Event, boolean> {
  const wonders = isQuestion(text) || /\b(dime|cuentame|explicame|ensename|hablame|quiero saber)\b/.test(norm(text));
  const ready = answer(text);
  let said = "";
  if (ready) {
    said = ready;
    yield { type: "say", text: ready };
  } else {
    let n = 0;
    try {
      for await (const raw of think(systemPrompt(c, s.team?.kids), [...s.history.slice(-10), { role: "user", content: text }])) {
        const line = raw.replace(/[*_#`]|\p{Extended_Pictographic}/gu, "").trim();
        if (!line) continue;
        if (offers(line)) continue;
        if (unfit(line)) { if (!n) { said = FALLBACK; yield { type: "say", text: FALLBACK }; } break; }
        said += `${line} `;
        yield { type: "say", text: line };
        if (++n >= (wonders ? 3 : 2)) break;
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      console.error("modelo:", (e as Error).message);
    }
    if (!said) { said = wonders ? FALLBACK : pick(LISTEN); yield { type: "say", text: said }; }
    if (!wonders && !s.challenge) yield { type: "say", text: pick(GO_ON) };
  }
  s.history.push({ role: "user", content: text }, { role: "assistant", content: said.trim() });
  return wonders;
}

export async function* turn(s: Session, c: Child, input: Input, think: Think): AsyncGenerator<Event> {
  const all = s.team?.kids ?? [c];
  const shared = s.team ? { shared: true } : {};
  if ("tap" in input) {
    if (s.challenge) yield* judge(s, c, input.tap);
    return;
  }
  if ("event" in input) {
    if (input.event === "hello" && s.team) {
      for (const k of all) k.visits++;
      yield { type: "say", text: `¡Hola, ${all.map((k) => k.name).join(" y ")}! ¡Qué alegría verlos juntos! ¿Qué quieren saber hoy?`, mood: "happy" };
      yield { type: "listen" };
    } else if (input.event === "hello") {
      c.visits++;
      const liked = Object.values(c.likes);
      const missing = Object.keys(ASK).find((k) => !c.likes[k]);
      const hi = c.visits === 1 ? `¡Hola, ${c.name}! Soy Bobul. ¡Qué alegría conocerte!` : `¡Hola, ${c.name}! ¡Volviste!${liked.length ? ` Me acuerdo de algo que te gusta: ${pick(liked)}.` : ""}`;
      s.asked = missing;
      yield { type: "say", text: `${hi} ${missing ? ASK[missing] : "¿Qué quieres saber hoy?"}`, mood: "happy" };
      yield { type: "listen" };
    } else if (input.event === "story") {
      const st = s.story!;
      for (const k of all) k.visits++;
      yield { type: "say", text: `¡Hola, ${together(all.map((k) => k.name))}! ${st.ideas.length ? "¡Seguimos con nuestro cuento!" : "Hoy ustedes escriben el cuento. ¡Empieza la aventura!"}`, mood: "happy" };
      yield* enter(s, c, st.level);
    } else if (input.event === "show") yield* show(s.story!);
    else if (input.event === "start") {
      for (const k of all) k.visits++;
      if (s.team) yield { type: "say", text: `¡Hola, ${all.map((k) => k.name).join(" y ")}! ¡Qué bueno verlos juntos! ¡A jugar en equipo!`, mood: "happy" };
      else yield { type: "say", text: c.visits === 1 ? `¡Hola, ${c.name}! Soy Bobul. ¡A jugar!` : `¡Hola, ${c.name}! ¡A jugar!`, mood: "happy" };
      yield* ask(s, c, 1);
    } else if (input.event === "play") {
      s.done = 0; s.asked = undefined;
      yield { type: "say", text: "¡A jugar!", mood: "happy" };
      yield* ask(s, c, 1);
    } else if (input.event === "quiet") {
      // Nadie habló: una ayuda, luego otra, y después se espera en silencio.
      const n = ++s.quiet;
      if (s.story && s.phase === "invent" && n <= 2) yield { type: "say", text: n === 1 ? `${LEVELS[s.story.level].example} ${LEVELS[s.story.level].ask}` : "Digan lo primero que se les ocurra. O digan «inventa tú», y yo invento." };
      else if (s.story && s.phase !== "trial") { /* espera callado */ }
      else if (s.challenge && n === 1) yield { type: "say", text: `${s.team ? "Piénsenlo juntos, sin afán." : "Tómate tu tiempo."} ${s.challenge.say}` };
      else if (s.challenge && n === 2) yield { type: "say", text: "Di «una pista» si necesitas ayuda." };
      else if (!s.challenge && !s.over && n === 1) yield { type: "say", text: "Di «a jugar» para jugar. O pregúntame lo que quieras." };
      yield { type: "listen" };
    } else yield* finish(s);
    return;
  }
  s.quiet = 0;

  const text = input.text.trim().slice(0, 300);
  const t = norm(text);
  const danger = care(text);
  if (danger) {
    // Jugando juntos no se sabe quién habló: el aviso queda en los dos.
    if (danger.alert) for (const k of all) k.alerts = [...k.alerts, { at: new Date().toISOString(), text, ...shared }].slice(-100);
    s.asked = undefined;
    yield { type: "say", text: danger.say, mood: "care" };
    return; // sin pregunta ni escucha: que vaya con un adulto
  }
  if (isQuestion(text)) for (const k of all) k.questions = [...k.questions, { at: new Date().toISOString(), text, ...shared }].slice(-200);

  if (s.story) {
    if (s.phase !== "done" && /\b(chao|adios|no quiero (jugar )?mas|quiero parar)\b/.test(t)) {
      yield { type: "say", text: "Guardo nuestro cuento aquí mismo. ¡Después seguimos!", mood: "happy" };
      yield { type: "bye" };
      return;
    }
    if (!s.challenge) return yield* tell(s, c, text, think);
  } else if (s.over && /\b(chao|adios|no|ya)\b/.test(t) && !isQuestion(text)) {
    yield { type: "say", text: "¡Chao! Me encantó jugar contigo.".replace("contigo", s.team ? "con ustedes" : "contigo"), mood: "happy" };
    yield { type: "bye" };
    return;
  }
  if (!s.story && (/\b(chao|adios|no quiero (jugar )?mas|ya me cans[eo]|estoy cansad[oa]|quiero parar)\b/.test(t) || Date.now() - s.started > MAX_MS)) return yield* finish(s);

  if (s.challenge) {
    const ch = s.challenge;
    const option = isQuestion(text) && t.split(" ").length > 4 ? null : chosen(text, ch);
    if (option && option !== "many" && option !== "name") return yield* judge(s, c, option);
    if (option === "many" && s.team) {
      // Hablaron a la vez y dijeron cosas distintas: si la buena está ahí, el equipo acertó.
      const heard = heardOptions(text, ch);
      if (heard.length < ch.options.length && heard.includes(ch.answer)) {
        yield { type: "say", text: "¡Los oí a los dos!" };
        return yield* judge(s, c, ch.answer);
      }
      yield { type: "say", text: "Oí respuestas distintas. Pónganse de acuerdo. ¿Cuál color escogen?" };
      yield { type: "listen" };
      return;
    }
    if (/\b(no se|ayuda|ayudame|una pista|pista)\b/.test(t)) {
      yield { type: "say", text: `Para eso estoy. ${ch.hints[Math.min(s.tries, 1)]}` };
      s.tries = Math.max(1, s.tries);
    } else if (option === "name") yield { type: "say", text: "¡Esa buscamos! ¿De qué color es su tarjeta?" };
    else if (option === "many") yield { type: "say", text: "Oí más de una. ¿Cuál escoges?" };
    else if (/\b(repite|otra vez|que dijiste|no escuche|no entendi|como)\b/.test(t) && t.split(" ").length <= 4) yield { type: "say", text: ch.say };
    else if (isQuestion(text)) { yield* talk(s, c, text, think); yield { type: "say", text: `Y ahora, volvamos. ${ch.say}` }; }
    // Con el micrófono siempre abierto entra también la charla de la sala: se avisa una vez sí y otra no.
    else if (++s.misses % 2) yield { type: "say", text: s.team ? "No les entendí. Digan el color de la tarjeta." : "No te entendí. Di el color de la tarjeta." };
    yield { type: "listen" };
    return;
  }

  if (/\b(juguemos|quiero jugar|vamos a jugar|a jugar|otro juego|jugamos|jugar|otra ronda|otra vez)\b/.test(t)) return yield* turn(s, c, { event: "play" }, think);

  if (s.asked && !isQuestion(text)) {
    const like = likeFrom(text);
    const key = s.asked;
    s.asked = undefined;
    if (like) {
      c.likes[key] = like;
      yield { type: "say", text: `¡${like}! Me encanta, lo voy a recordar. Di «a jugar» para jugar, o pregúntame lo que quieras.`, mood: "happy" };
      yield { type: "listen" };
      return;
    }
  }
  yield* talk(s, c, text, think);
  yield { type: "listen" };
}
