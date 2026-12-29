/** La página: pantallas, turnos y panel del adulto. Lo que se dice y se enseña lo decide el servidor. */
import { Face, type Mood } from "./face.ts";
import { Music } from "./music.ts";
import { actor, place, star } from "./scenes.ts";
import { Mic, Speaker, type Voice } from "./sound.ts";

type Kid = { id: string; name: string; age: number; animal: string };
type Option = { id: string; name: string; pic?: string; times?: number; text?: string };
type Challenge = { skill: string; say: string; big?: string; scene?: { pic: string; times: number; gone?: number; plus?: number }; options: Option[] };
type Turn = { name: string; animal: string };
type Event =
  | { type: "say"; text: string; mood?: "happy" | "care"; voice: Voice }
  | { type: "challenge"; challenge: Challenge; n: number; of: number; turn?: Turn }
  | { type: "mark"; option: string; good: boolean }
  | { type: "drop"; option: string }
  | { type: "mission"; text: string; pics: string[] }
  | { type: "scene"; place: string; who: string; lights: number; music?: boolean }
  | { type: "idea"; text: string; pics: string[] } | { type: "light"; n: number } | { type: "end"; names: string }
  | { type: "listen" } | { type: "curtain" } | { type: "bye" } | { type: "error" };
type Screen = "loading" | "who" | "talk" | "game" | "mission" | "story" | "end" | "adults";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, text = "", cls = "") => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
const face = new Face($("bobul"));
const mic = new Mic();
const speaker = new Speaker();
const music = new Music(speaker.ctx);
let kid: Kid | null = null;
/** Con quién juega, en «Jugar juntos». */
let mate: Kid | null = null;
const path = (what: string) => `${what}/${kid!.id}${mate ? `?con=${mate.id}` : ""}`;
let animals: string[] = [];
let turnId = 0;
let running: AbortController | null = null;
/** Cuántas veces seguidas ha ayudado Bobul sin que nadie hable. */
let nudges = 0;
/** Cambios de pantalla que esperan a que Bobul termine la frase; si lo interrumpen, se hacen ya. */
let stage: (() => void)[] = [];
/** Para medir en pruebas: cuándo calló el niño y cuándo empezó a sonar Bobul. */
const timing = { heard: 0, spoke: 0, text: "" };
Object.assign(window, { bobul: { face, timing } });

face.mouth = () => speaker.mouth() ?? null;
const screen = (s: Screen) => { document.body.dataset.screen = s; };
const at = () => document.body.dataset.screen as Screen;
const notice = (t: string) => { $("notice").textContent = t; };
const calm = (): Mood => (at() === "game" ? "look" : "idle");
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`/api/${path}`, init);
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data as T;
}

/** Corta lo que esté pasando: voz, escucha y respuesta en camino. */
function hush() {
  turnId++;
  running?.abort();
  running = null;
  speaker.stop();
  mic.end(false);
  document.body.dataset.mic = "off";
  const late = stage;
  stage = [];
  for (const show of late) show();
}

async function send(input: unknown) {
  if (!kid) return;
  hush();
  const id = turnId;
  const mine = () => id === turnId;
  running = new AbortController();
  face.mood = "event" in (input as object) ? calm() : "think";
  let spoken: Promise<unknown> = Promise.resolve();
  let listen = false, bye = false, curtain = false, waitingMood: Mood = calm();
  try {
    const r = await fetch(`/api/${path("turn")}`, { method: "POST", body: JSON.stringify(input), signal: running.signal });
    if (!r.ok || !r.body) throw new Error();
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done || !mine()) break;
      rest += value;
      const lines = rest.split("\n");
      rest = lines.pop()!;
      for (const line of lines) {
        const e = JSON.parse(line) as Event;
        if (e.type === "say") {
          const before = spoken;
          const playing = speaker.play(e.voice, inStory() ? 0.45 : 0.12);
          if (!timing.spoke) timing.spoke = performance.now();
          void before.then(() => { if (mine()) { face.mood = e.mood ?? "talk"; $("caption").textContent = inStory() ? e.text : ""; $("caption").className = e.text.split("\n").some((l) => l.length > 40) ? "long" : ""; } });
          spoken = Promise.all([before, playing]);
          waitingMood = e.mood === "care" ? "care" : calm();
        } else if (e.type === "listen") listen = true;
        else if (e.type === "bye") bye = true;
        else if (e.type === "curtain") curtain = true;
        else if (e.type === "error") throw new Error();
        else if (e.type !== "mark" && e.type !== "drop") {
          // El dibujo cambia cuando Bobul termina de hablar del anterior.
          const show = () => {
            if (e.type === "challenge") showChallenge(e.challenge, e.n, e.of, e.turn);
            else if (e.type === "mission") showMission(e.text, e.pics);
            else showStory(e);
          };
          stage.push(show);
          if (e.type === "scene") story = true;
          spoken = spoken.then(() => { if (mine() && stage.includes(show)) { stage = stage.filter((x) => x !== show); show(); } });
        } else showMark(e);
      }
    }
    await spoken;
    if (!mine()) return;
    face.mood = waitingMood;
    if (bye) return void showWho();
    if (curtain) return; // la función terminó: queda la estrella, sin micrófono
    void hear(listen);
  } catch {
    if (mine()) { $("cards").classList.remove("busy"); face.mood = calm(); notice("Bobul se enredó un momento."); setTimeout(() => { if (mine()) void hear(); }, 1200); }
  }
}

/** En la TV la voz sale con retraso: ese rato se ignora, para que Bobul no se oiga a sí mismo. */
const TAIL = new URLSearchParams(location.search).has("tv") ? 500 : 100;
const NUDGE = 9000;
type Got = { text: string; sure?: boolean; who?: { ids: string[]; event: Start } | null };

/** Escucha hasta oír palabras. El micrófono no se cierra: solo deja de escuchar mientras Bobul habla. */
async function ears(to: string, mine: () => boolean, quiet: () => boolean): Promise<Got | null> {
  for (let carry = false; mine(); ) {
    try {
      await mic.open();
    } catch {
      notice("Para hablar con Bobul, un adulto debe permitir el micrófono en el navegador.");
      await new Promise((r) => setTimeout(r, 3000));
      continue;
    }
    if (!mine()) return null;
    notice("");
    document.body.dataset.mic = "on";
    try {
      const h = await mic.listen((audio, signal) => api<Got>(to, { method: "POST", body: audio, signal }), NUDGE, carry ? 0 : TAIL, carry);
      if (!mine()) return null;
      if ("got" in h) return h.got;
      if (h.nothing === "silence" && quiet()) return null;
      carry = true;
    } catch {
      if (!mine()) return null;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  return null;
}

/** `nudge`: si nadie habla, Bobul ayuda. Tras algo delicado o al terminar, solo espera. */
async function hear(nudge = true) {
  const id = turnId;
  let silences = 0;
  music.stop();
  face.mood = at() === "game" ? "look" : "listen";
  let wait = false;
  const got = await ears(path("hear"), () => id === turnId && !!kid, () => {
    silences++;
    if ((at() === "mission" || at() === "end") && silences > 6) { void showWho(); return true; }
    return (wait = nudge && nudges < 2);
  });
  if (id !== turnId) return;
  document.body.dataset.mic = "off";
  if (got) { nudges = 0; Object.assign(timing, { heard: performance.now(), spoke: 0, text: got.text }); void send({ text: got.text }); }
  else if (wait) { nudges++; void send({ event: "quiet" }); }
}

/** En el cuento cambian el ritmo, los subtítulos y el fondo. */
let story = false;
const inStory = () => story;
function showStory(e: Extract<Event, { type: "scene" | "idea" | "light" | "end" }>) {
  if (e.type === "scene") {
    document.body.dataset.story = "on";
    if ($("backdrop").dataset.place !== e.place) {
      $("backdrop").dataset.place = e.place;
      $("backdrop").innerHTML = place(e.place);
      $("backdrop").animate([{ opacity: 0, transform: "scale(1.08)" }, { opacity: 1, transform: "none" }], { duration: 900, easing: "ease-out" });
    }
    $("actor").innerHTML = actor(e.who);
    $("actor").animate([{ transform: "translateY(60%)", opacity: 0 }, { transform: "translateY(-4%)", opacity: 1, offset: 0.7 }, { transform: "none" }], { duration: 700, easing: "ease-out" });
    $("idea").replaceChildren();
    $("star").innerHTML = star(e.lights);
    screen("story");
    if (e.music) music.start(0.45);
  } else if (e.type === "idea") {
    $("idea").replaceChildren(...(e.pics.length ? e.pics : ["✨"]).map((x) => el("span", x)));
    music.pop();
  } else if (e.type === "light") {
    $("star").innerHTML = star(e.n, e.n);
    $("star").animate([{ transform: "scale(1)" }, { transform: "scale(2.1) rotate(12deg)", offset: 0.35 }, { transform: "scale(1)" }], { duration: 1600, easing: "ease-in-out" });
    music.chime();
  } else {
    $("end").querySelector("h2")!.textContent = e.names;
    $("star").innerHTML = star(5);
    screen("end");
    music.chime();
    music.start(0.7);
  }
}
function showTurn(t?: Turn) {
  const box = $("turn");
  if (!t) { box.replaceChildren(); return; }
  if (box.textContent === t.animal + t.name) return;
  box.replaceChildren(el("span", t.animal), el("strong", t.name));
  box.animate([{ transform: "scale(.6)" }, { transform: "scale(1.12)" }, { transform: "scale(1)" }], { duration: 420, easing: "ease-out" });
}
function showChallenge(c: Challenge, n: number, of: number, turn?: Turn) {
  showTurn(turn);
  screen("game");
  face.mood = "look";
  const big = $("big");
  // Una letra sola se confunde (la «l» parece un 1): va en mayúscula y minúscula.
  big.textContent = /^\p{L}$/u.test(c.big ?? "") ? `${c.big!.toUpperCase()} ${c.big}` : c.big ?? "";
  big.className = c.scene ? "small" : (c.big?.length ?? 0) > 2 ? "word" : "";
  $("scene").replaceChildren(...(c.scene ? Array.from({ length: c.scene.times + (c.scene.plus ?? 0) }, (_, i) =>
    el("span", c.scene!.pic, i >= c.scene!.times ? "plus" : i >= c.scene!.times - (c.scene!.gone ?? 0) ? "gone" : "")) : []));
  $("scene").className = !c.big && (c.scene?.times ?? 9) <= 5 ? "few" : "";
  $("cards").replaceChildren(...c.options.map((o) => {
    const b = el("button", o.text ?? (o.pic ?? "").repeat(1), o.times ? "many" : "");
    if (o.times) b.replaceChildren(...Array.from({ length: o.times }, () => el("span", o.pic)));
    b.dataset.id = o.id;
    b.setAttribute("aria-label", o.name);
    b.onclick = () => { $("cards").classList.add("busy"); void send({ tap: o.id }); };
    return b;
  }));
  $("cards").classList.remove("busy");
  $("steps").replaceChildren(...Array.from({ length: of }, (_, i) => el("li", "", i < n - 1 ? "on" : "")));
}
function showMark(e: { type: "mark"; option: string; good: boolean } | { type: "drop"; option: string }) {
  const b = $("cards").querySelector(`[data-id="${CSS.escape(e.option)}"]`);
  if (e.type === "drop") { b?.classList.add("dropped"); $("cards").classList.remove("busy"); }
  else b?.classList.add(e.good ? "good" : "bad");
}
function showMission(text: string, pics: string[]) {
  $("mission-text").textContent = text;
  $("mission-pics").textContent = pics.join(" ");
  screen("mission");
}

// ── Quién juega ──────────────────────────────────────────────────────────────
async function showWho() {
  stage = [];
  hush();
  music.stop();
  story = false;
  document.body.dataset.story = document.body.dataset.show = "off";
  $("caption").textContent = "";
  nudges = 0;
  kid = mate = null;
  showTurn();
  face.mood = "idle";
  notice("");
  const data = await api<{ children: Kid[]; animals: string[]; show: boolean }>("children");
  animals = data.animals;
  const begin = (event: Start, c: Kid, other: Kid | null = null) => {
    // El primer toque es lo que deja sonar la voz.
    hush();
    void speaker.ctx.resume();
    kid = c;
    mate = other;
    $("who").textContent = other ? "🏠" : c.animal;
    document.body.dataset.show = event === "show" ? "on" : "off";
    if (event === "story" || event === "show") story = true;
    else screen("talk");
    void send({ event });
  };
  const cards = data.children.map((c) => {
    const go = (event: "start" | "hello") => () => begin(event, c);
    const play = el("button", "¡Jugar!", "go red");
    const talk = el("button", "Hablar", "go navy");
    play.setAttribute("aria-label", `Jugar con ${c.name}`);
    talk.setAttribute("aria-label", `Hablar con ${c.name}`);
    play.onclick = go("start");
    talk.onclick = go("hello");
    const card = el("div", "", "kid");
    card.append(el("span", c.animal), el("strong", c.name), play, talk);
    return card;
  });
  const add = el("button", "Agregar niño", "link");
  add.onclick = newKid;
  const side = el("div", "", "side");
  if (data.children.length) {
    const [a, b] = data.children;
    const tale = el("button", "Cuento", "both tale");
    tale.prepend(el("span", "⭐"));
    tale.onclick = () => (data.children.length <= 2 ? begin("story", a, b ?? null) : pickTwo(data.children, (x, y) => begin("story", x, y)));
    side.append(tale);
    if (data.show) {
      const fun = el("button", "Función", "both fun");
      fun.prepend(el("span", "🎬"));
      fun.onclick = () => begin("show", a);
      side.append(fun);
    }
  }
  if (data.children.length > 1) {
    const both = el("button", "Juntos", "both");
    const [a, b] = data.children;
    both.prepend(el("span", data.children.length === 2 ? a.animal + b.animal : "👫"));
    both.onclick = () => (data.children.length === 2 ? begin("start", a, b) : pickTwo(data.children, (x, y) => begin("start", x, y)));
    side.append(both);
  }
  $("kids").replaceChildren(...cards, side);
  $("add").replaceChildren(add);
  $("title").textContent = data.children.length ? "Digan «cuento», «juntos» o su nombre" : "¡Hola! ¿Quién va a jugar?";
  screen("who");
  if (data.children.length) void door(data.children, begin);
}

/** Entrar diciendo el nombre. Necesita que el navegador ya deje sonar la voz (en la TV, desde el inicio). */
let greet: (() => void) | null = null;
type Start = "start" | "hello" | "story" | "show";
async function door(kids: Kid[], begin: (event: Start, c: Kid, other?: Kid | null) => void) {
  const id = turnId;
  const mine = () => id === turnId && at() === "who" && !dialog.open;
  greet = null;
  if (speaker.ctx.state !== "running") { greet = () => void door(kids, begin); return; }
  try {
    const { voice } = await api<{ voice: Voice }>("door", { method: "POST" });
    if (!mine()) return;
    face.mood = "talk";
    await speaker.play(voice);
    while (mine()) {
      face.mood = "listen";
      const got = await ears("door/hear", mine, () => false);
      if (!mine()) return;
      const [a, b] = got?.who?.ids.map((x) => kids.find((k) => k.id === x)!) ?? [];
      if (got?.who?.event === "show") return begin("show", kids[0]);
      if (a) return begin(got!.who!.event, a, b ?? null);
    }
  } catch { if (mine()) setTimeout(() => { if (mine()) void door(kids, begin); }, 1500); }
}

const dialog = $<HTMLDialogElement>("dialog");
function form(title: string, fields: string, ok: string, submit: (f: FormData) => Promise<string | void> | string | void) {
  dialog.innerHTML = `<form><h2></h2>${fields}<p class="error" role="alert"></p><div class="actions"><button class="red">${ok}</button><button type="button">Cancelar</button></div></form>`;
  dialog.querySelector("h2")!.textContent = title;
  const f = dialog.querySelector("form")!;
  (f.querySelector("[type=button]") as HTMLElement).onclick = () => dialog.close();
  f.onsubmit = async (e) => {
    e.preventDefault();
    const error = await submit(new FormData(f));
    if (error) f.querySelector(".error")!.textContent = error;
  };
  hush();
  if (!dialog.open) dialog.showModal();
}
function pickTwo(kids: Kid[], then: (a: Kid, b: Kid) => void) {
  form("¿Quiénes juegan juntos?", `<div class="pick" id="two"></div>`, "¡Jugar!", (f) => {
    const two = f.getAll("two").map((id) => kids.find((k) => k.id === id)!);
    if (two.length !== 2) return "Escoge a dos.";
    dialog.close();
    then(two[0], two[1]);
  });
  dialog.querySelector("#two")!.replaceChildren(...kids.map((k) => {
    const label = el("label", `${k.animal} ${k.name}`);
    const box = Object.assign(document.createElement("input"), { type: "checkbox", name: "two", value: k.id });
    label.prepend(box);
    return label;
  }));
}
function newKid() {
  form("¿Quién va a jugar?", `<label>Nombre<input name="name" maxlength="20" autocomplete="off" required></label><label>Edad<input name="age" type="number" min="3" max="12" required></label>
<fieldset><legend>Su animal</legend><div class="pick">${animals.map((a, i) => `<label><input type="radio" name="animal" value="${a}" ${i ? "" : "checked"}>${a}</label>`).join("")}</div></fieldset>`, "Guardar", async (f) => {
    try {
      await api("children", { method: "POST", body: JSON.stringify({ name: f.get("name"), age: Number(f.get("age")), animal: f.get("animal") }) });
      dialog.close();
    } catch (e) { return (e as Error).message; }
  });
}

// ── Para adultos ─────────────────────────────────────────────────────────────
type Said = { at: string; text: string; shared?: boolean };
type Report = Kid & { likes: Record<string, string>; questions: Said[]; alerts: Said[]; skills: { name: string; last?: number[]; mastered?: boolean }[] };
const when = (iso: string) => new Date(iso).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
async function showAdults(id?: string) {
  hush();
  mic.close();
  const { children } = await api<{ children: Kid[] }>("children");
  const chosen = children.find((c) => c.id === id) ?? children[0];
  if (!chosen) return showWho();
  const r = await api<Report>(`children/${chosen.id}`);
  const p = $("panel");
  p.innerHTML = `<header><div class="wrap"><button class="link" id="back">Volver a Bobul</button><div role="tablist" id="tabs"></div></div></header><div class="wrap main"><section class="alerts"><h2>Dijo algo que conviene hablar</h2><ul></ul></section>
<div class="cols"><section><h2>Lo que está aprendiendo</h2><dl></dl></section><section><h2>Lo que preguntó</h2><ul class="q"></ul><h2 class="gap">Lo que le gusta</h2><p id="likes"></p><h2 class="gap">Sus datos</h2><p>Todo está en esta Mac. El audio no se guarda.</p><button class="link danger" id="erase"></button></section></div></div>`;
  $("back").onclick = () => void showWho();
  $("tabs").replaceChildren(...children.map((c) => {
    const b = el("button", c.name, "tab");
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(c.id === r.id));
    b.onclick = () => void showAdults(c.id);
    return b;
  }));
  const row = (x: Said) => { const li = el("li", `${x.text} `); li.append(el("time", when(x.at) + (x.shared ? " · jugando juntos, pudo ser cualquiera de los dos" : ""))); return li; };
  (p.querySelector(".alerts") as HTMLElement).hidden = !r.alerts.length;
  p.querySelector(".alerts ul")!.replaceChildren(...r.alerts.map(row));
  p.querySelector("dl")!.replaceChildren(...r.skills.map((s) => {
    const d = el("div", "", s.last ? "" : "later");
    const good = s.last?.filter(Boolean).length ?? 0;
    d.append(el("dt", s.name), el("dd", !s.last ? "Todavía no empieza" : s.mastered ? "Lo domina" : `Practicando: ${good} de ${s.last.length} al primer intento`));
    return d;
  }));
  p.querySelector(".q")!.replaceChildren(...(r.questions.length ? r.questions.map(row) : [el("li", "Todavía no ha hecho preguntas.")]));
  $("likes").textContent = Object.values(r.likes).join(", ") || "Bobul todavía no lo sabe.";
  $("erase").textContent = `Borrar todo lo de ${r.name}`;
  $("erase").onclick = () => form(`¿Borrar todo lo de ${r.name}?`, "<p>Se borran su avance, sus preguntas y sus avisos. No se puede deshacer.</p>", "Borrar", async () => {
    await api(`children/${r.id}`, { method: "DELETE" });
    dialog.close();
    await showAdults();
  });
  screen("adults");
}

// ── Botones y ondas ──────────────────────────────────────────────────────────
$("mic").onclick = () => {
  if (document.body.dataset.mic === "on") { mic.end(true); return; }
  hush();
  notice("");
  void hear();
};
// Sin permiso previo del navegador, el primer toque en cualquier parte deja sonar la voz.
addEventListener("pointerup", () => { void speaker.ctx.resume().then(() => { const g = greet; greet = null; if (at() === "who" && !dialog.open) g?.(); }); });
dialog.addEventListener("close", () => { if (at() === "who") void showWho(); });
$("play").onclick = () => void send({ event: "play" });
$("bye").onclick = () => void showWho();
$("who").onclick = () => void showWho();
$("adults").onclick = () => void showAdults();
addEventListener("pointermove", (e) => { face.pointer = { x: e.clientX, y: e.clientY }; });

const canvas = $<HTMLCanvasElement>("waves");
const pen = canvas.getContext("2d")!;
(function waves(t: number) {
  requestAnimationFrame(waves);
  face.level = mic.level;
  if (document.body.dataset.mic !== "on") return;
  pen.clearRect(0, 0, 900, 148);
  pen.fillStyle = "#FFC93C";
  for (let i = 0; i < 7; i++) for (const side of [-1, 1]) {
    const h = 20 + mic.level * 120 * (0.45 + 0.55 * Math.abs(Math.sin(t / 130 + i * 1.7))) * (1 - i * 0.08);
    pen.beginPath();
    pen.roundRect(450 + side * (125 + i * 42) - 10, 74 - h / 2, 20, h, 10);
    pen.fill();
  }
})(0);

(async function wake() {
  for (;;) {
    const s = await api<{ ready: boolean; failure: string }>("status").catch(() => null);
    if (s?.ready) break;
    notice(s?.failure ? `Bobul no pudo despertar. ${s.failure}` : "Bobul se está despertando…");
    await new Promise((r) => setTimeout(r, 500));
  }
  await showWho();
})();
