/**
 * La ruta desde cero y sus retos. Todo sale de código: la respuesta correcta se conoce siempre.
 * Los dibujos son los emoji del sistema, que los niños ya reconocen.
 */
import { norm, numbers, sounds } from "./text.ts";

export type Option = { id: string; name: string; pic?: string; times?: number; text?: string };
export type Challenge = {
  skill: SkillId;
  say: string;
  big?: string;
  scene?: { pic: string; times: number; gone?: number; plus?: number };
  options: Option[];
  answer: string;
  hints: [string, string];
  explain: string;
  /** Decir el nombre sería repetir la pregunta: solo vale el color o el lugar de la tarjeta. */
  byColor?: boolean;
};
export type SkillId = (typeof SKILLS)[number]["id"];
export type SkillState = { last: number[]; mastered: boolean; due?: string; step: number };
export type Progress = Partial<Record<SkillId, SkillState>>;

export const SKILLS = [
  { id: "rhymes", area: "reading", name: "Rimas" },
  { id: "first-sound", area: "reading", name: "Con qué sonido empieza" },
  { id: "vowels", area: "reading", name: "Las vocales" },
  { id: "syllables", area: "reading", name: "Leer sílabas" },
  { id: "words", area: "reading", name: "Leer palabras" },
  { id: "count", area: "math", name: "Contar hasta 10" },
  { id: "compare", area: "math", name: "Cuál tiene más" },
  { id: "add", area: "math", name: "Sumar hasta 10" },
  { id: "subtract", area: "math", name: "Restar hasta 10" },
  { id: "teens", area: "math", name: "Números del 11 al 20" },
] as const;

const PIC: Record<string, string> = {
  mano: "✋", sol: "☀️", pez: "🐟", luna: "🌙", gato: "🐱", pato: "🦆", casa: "🏠", vaca: "🐮", perro: "🐶", oso: "🐻",
  flor: "🌸", árbol: "🌳", manzana: "🍎", banano: "🍌", uva: "🍇", queso: "🧀", huevo: "🥚", pan: "🍞", tren: "🚂",
  avión: "✈️", zapato: "👟", llave: "🔑", libro: "📖", lápiz: "✏️", balón: "⚽", estrella: "⭐", nube: "☁️", abeja: "🐝",
  elefante: "🐘", imán: "🧲", isla: "🏝️", ojo: "👁️", oreja: "👂", oveja: "🐑", unicornio: "🦄", ratón: "🐭", rana: "🐸",
  león: "🦁", mono: "🐵", mariposa: "🦋", pera: "🍐", piña: "🍍", taza: "☕", tortuga: "🐢", tomate: "🍅", silla: "🪑",
  serpiente: "🐍", campana: "🔔", corazón: "❤️", caracol: "🐌", camión: "🚚", limón: "🍋", fresa: "🍓", foca: "🦭",
};
const RHYMES: string[][] = [["gato", "pato"], ["luna", "aceituna"], ["león", "ratón", "avión", "balón", "camión", "limón", "corazón"], ["sol", "caracol"], ["oveja", "abeja", "oreja"], ["rana", "manzana", "campana"], ["mano", "banano"]]
  .map((g) => g.filter((w) => PIC[w])).filter((g) => g.length > 1);
/** Letra, cómo se llama, la palabra de muestra y las que empiezan igual. */
const SOUNDS = [
  { letter: "m", name: "eme", like: "mesa", words: ["mano", "manzana", "mono", "mariposa"] },
  { letter: "p", name: "pe", like: "papá", words: ["pez", "pato", "perro", "pan", "pera", "piña"] },
  { letter: "s", name: "ese", like: "sapo", words: ["sol", "silla", "serpiente"] },
  { letter: "l", name: "ele", like: "leche", words: ["luna", "libro", "lápiz", "león", "limón"] },
];
const VOWELS = [
  { letter: "a", words: ["árbol", "avión", "abeja"] }, { letter: "e", words: ["elefante", "estrella"] },
  { letter: "i", words: ["imán", "isla"] }, { letter: "o", words: ["oso", "ojo", "oreja", "oveja"] },
  { letter: "u", words: ["uva", "unicornio"] },
];
const EASY = ["sol", "pan", "mono", "luna", "oso", "pato", "mano", "casa", "gato", "uva", "pera", "rana", "vaca", "ojo"];
const COUNT = ["🍎", "⭐", "🐥", "🎈", "🍓", "🐟"];

export type Rand = () => number;
const pick = <T>(xs: readonly T[], r: Rand): T => xs[Math.floor(r() * xs.length)];
function shuffle<T>(xs: T[], r: Rand): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const between = (a: number, b: number, r: Rand) => a + Math.floor(r() * (b - a + 1));
const plain = (w: string) => norm(w);
const opt = (w: string): Option => ({ id: plain(w), name: w, pic: PIC[w] });
const say3 = (o: Option[]) => `${o[0].name}, ${o[1].name}, ${o[2].name}`;
const num = (n: number): Option => ({ id: String(n), name: String(n), text: String(n) });
function near(n: number, r: Rand, min = 0): Option[] {
  const wrong = shuffle([n - 2, n - 1, n + 1, n + 2].filter((x) => x >= min), r).slice(0, 2);
  return shuffle([n, ...wrong].map(num), r);
}
const others = (r: Rand, n: number, ok: (w: string) => boolean) => shuffle(Object.keys(PIC).filter(ok), r).slice(0, n);

const MAKE: Record<SkillId, (r: Rand) => Challenge> = {
  rhymes(r) {
    const group = pick(RHYMES, r);
    const [model, good] = shuffle(group, r);
    const options = shuffle([good, ...others(r, 2, (w) => !group.includes(w) && plain(w).slice(-2) !== plain(good).slice(-2))].map(opt), r);
    return { skill: "rhymes", say: `¿Cuál suena parecido a ${model}?`, big: PIC[model], options, answer: plain(good),
      hints: [`Escucha cómo terminan: ${say3(options)}. ¿Cuál termina como ${model}?`, `Escucha otra vez: ${model}, ${good}. ¿Cuál es?`],
      explain: `${model} y ${good} terminan igual. ¡Riman!` };
  },
  "first-sound"(r) {
    const s = pick(SOUNDS, r);
    const good = pick(s.words, r);
    const options = shuffle([good, ...others(r, 2, (w) => plain(w)[0] !== s.letter)].map(opt), r);
    return { skill: "first-sound", say: `Esta es la letra ${s.name}. Suena como al empezar a decir ${s.like}. ¿Cuál dibujo empieza igual?`, big: s.letter, options, answer: plain(good),
      hints: [`Digámoslos juntos: ${say3(options)}. ¿Cuál empieza como ${s.like}?`, `Escucha el comienzo: ${s.like}, ${good}. ¿Cuál es?`],
      explain: `${good} empieza con la letra ${s.name}, igual que ${s.like}.` };
  },
  vowels(r) {
    const v = pick(VOWELS, r);
    const good = pick(v.words, r);
    const options = shuffle([good, ...others(r, 2, (w) => plain(w)[0] !== v.letter && plain(w)[0] !== "h")].map(opt), r);
    return { skill: "vowels", say: `Esta es la letra ${v.letter}. ¿Cuál dibujo empieza con ${v.letter}?`, big: v.letter, options, answer: plain(good),
      hints: [`Digámoslos juntos: ${say3(options)}. ¿Cuál empieza con ${v.letter}?`, `Abre la boca y di: ${v.letter}, ${v.letter}, ${good}. ¿Cuál es?`],
      explain: `${good} empieza con ${v.letter}.` };
  },
  syllables(r) {
    const c = pick(["m", "p", "s", "l"], r);
    const [good, b, d] = shuffle(["a", "e", "i", "o", "u"], r).map((v) => c + v);
    const options = shuffle([good, b, d].map((t): Option => ({ id: t, name: t, text: t })), r);
    const s = SOUNDS.find((x) => x.letter === c)!;
    return { skill: "syllables", byColor: true, say: `Di el color. ¿En qué tarjeta dice ${good}?`, options, answer: good,
      hints: [`Todas empiezan con ${s.name}. Mira la segunda letra. ${good} termina con ${good[1]}.`, `Busca la que tiene la letra ${good[1]}. ¿Dónde dice ${good}?`],
      explain: `La ${s.name} con la ${good[1]} dice ${good}.` };
  },
  words(r) {
    const good = pick(EASY, r);
    const options = shuffle([good, ...others(r, 2, (w) => EASY.includes(w) && w !== good)].map(opt), r);
    return { skill: "words", say: "Lee esta palabra despacio. ¿Cuál dibujo es?", big: good, options, answer: plain(good),
      hints: [`Empieza con ${good[0]} y termina con ${good.at(-1)}. Léela despacito.`, `Los dibujos son: ${say3(options)}. ¿Cuál está escrita?`],
      explain: `Ahí dice ${good}.` };
  },
  count(r) {
    const n = between(3, 10, r);
    return { skill: "count", say: "¿Cuántos hay? Cuéntalos en voz alta.", scene: { pic: pick(COUNT, r), times: n }, options: near(n, r, 1), answer: String(n),
      hints: ["Señala cada uno con el dedo, y di un número cada vez.", `Contemos juntos: ${Array.from({ length: n }, (_, i) => i + 1).join(", ")}. ¿Cuántos son?`],
      explain: `Hay ${n}. El último número que dices es cuántos hay.` };
  },
  compare(r) {
    const pic = pick(COUNT, r);
    const a = between(1, 4, r), b = a + between(2, 3, r);
    const c = Math.max(1, a - 1) === a ? a + 1 : a - 1;
    const options = shuffle([a, b, c].map((n): Option => ({ id: String(n), name: String(n), pic, times: n })), r);
    return { skill: "compare", say: "Di el color. ¿Cuál tarjeta tiene más?", options, answer: String(b),
      hints: ["Cuenta los de cada tarjeta. ¿En cuál hay más?", `Una tiene ${options[0].times}, otra ${options[1].times}, y otra ${options[2].times}. ¿Cuál es más?`],
      explain: `${b} es más que ${Math.max(a, c)}.` };
  },
  add(r) {
    const a = between(1, 6, r), b = between(1, Math.min(4, 10 - a), r);
    return { skill: "add", say: `Hay ${a}, y llegan ${b} más. ¿Cuántos quedan en total?`, big: `${a} + ${b}`, scene: { pic: pick(COUNT, r), times: a, plus: b }, options: near(a + b, r, 1), answer: String(a + b),
      hints: ["Cuéntalos todos, desde el primero hasta el último.", `Empieza en ${a} y sigue: ${Array.from({ length: b }, (_, i) => a + i + 1).join(", ")}. ¿A cuál llegaste?`],
      explain: `${a} más ${b} es ${a + b}.` };
  },
  subtract(r) {
    const a = between(4, 10, r), b = between(1, 3, r);
    return { skill: "subtract", say: `Había ${a}, y se fueron ${b}. ¿Cuántos quedan?`, big: `${a} − ${b}`, scene: { pic: pick(COUNT, r), times: a, gone: b }, options: near(a - b, r), answer: String(a - b),
      hints: ["Cuenta solo los que no están borrosos.", `Desde ${a}, cuenta para atrás: ${Array.from({ length: b }, (_, i) => a - i - 1).join(", ")}. ¿A cuál llegaste?`],
      explain: `${a} menos ${b} es ${a - b}.` };
  },
  teens(r) {
    const n = between(11, 20, r);
    const wrong = shuffle([n - 1, n + 1, n - 10, n + 10].filter((x) => x > 0), r).slice(0, 2);
    return { skill: "teens", byColor: true, say: `Di el color. ¿En qué tarjeta está el número ${n}?`, options: shuffle([n, ...wrong].map(num), r), answer: String(n),
      hints: [n === 20 ? "Veinte son dos grupos de diez. Empieza con un dos." : `${n} es diez y ${n - 10} más. Empieza con un uno.`, n === 20 ? "Se escribe con un dos y un cero." : `Se escribe con un uno y un ${n - 10}.`],
      explain: `Ese es el ${n}.` };
  },
};
export const make = (skill: SkillId, rand: Rand = Math.random): Challenge => MAKE[skill](rand);

/** Cada tarjeta tiene siempre su color, en este orden: así se escoge hablando, sin saber leer. */
const PLACES = [/\b(roj[oa]s?|primer[oa]?)\b/, /\b(azul(es)?|segund[oa]|(del?|la|el) medio|del centro)\b/, /\b(verdes?|tercer[oa]?|ultim[oa])\b/];

/** Todas las opciones que se oyeron: con dos niños hablando a la vez puede haber varias. */
export function heardOptions(text: string, c: Challenge): string[] {
  const t = norm(text), words = t.split(" "), said = numbers(text);
  const places = c.options.filter((_, i) => PLACES[i]?.test(t));
  const named = c.byColor ? [] : c.options.filter((o) => (/^\d+$/.test(o.id) ? said.includes(Number(o.id)) : words.some((w) => sounds(w, o.id))));
  return [...new Set([...places, ...named].map((o) => o.id))];
}

/** Qué opción nombró el niño. null = ninguna; "many" = varias; "name" = la nombró, pero aquí hay que decir el color. */
export function chosen(text: string, c: Challenge): string | null {
  const t = norm(text);
  const places = c.options.filter((_, i) => PLACES[i]?.test(t));
  if (places.length) return places.length === 1 ? places[0].id : "many";
  const words = t.split(" ");
  const said = numbers(text);
  if (/\b(un|una)\b/.test(norm(text)) && !said.length) said.push(1);
  const hits = c.options.filter((o) => (/^\d+$/.test(o.id) ? said.includes(Number(o.id)) : words.some((w) => sounds(w, o.id))));
  if (hits.length && c.byColor) return "name";
  if (hits.length > 1 && /^\d+$/.test(hits[0].id)) return String(said.at(-1)); // contó en voz alta: vale el último
  return hits.length === 1 ? hits[0].id : hits.length ? "many" : null;
}

const DAYS = [1, 3, 7, 15, 30];
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

/** Tres aciertos seguidos al primer intento la dan por dominada; luego vuelve a repaso cada vez más lejos. */
export function record(p: Progress, skill: SkillId, firstTry: boolean, today: string): Progress {
  const s = p[skill] ?? { last: [], mastered: false, step: 0 };
  const last = [...s.last, firstTry ? 1 : 0].slice(-5);
  let { mastered, step, due } = s;
  if (mastered) {
    if (!firstTry) { mastered = false; step = 0; due = undefined; return { ...p, [skill]: { last: [0], mastered, step } }; }
    step = Math.min(step + 1, DAYS.length - 1);
    due = addDays(today, DAYS[step]);
  } else if (last.length >= 3 && last.slice(-3).every(Boolean)) {
    mastered = true; step = 0; due = addDays(today, DAYS[0]);
  }
  return { ...p, [skill]: { last, mastered, step, due } };
}

/** Primero lo que toca repasar; si no, lo siguiente de la ruta, alternando lectura y números. */
export function next(p: Progress, today: string, previous?: SkillId): SkillId {
  const area = SKILLS.find((s) => s.id === previous)?.area;
  const due = SKILLS.filter((s) => p[s.id]?.mastered && (p[s.id]!.due ?? "") <= today && s.id !== previous);
  if (due.length) return due[0].id;
  const open = (a: string) => SKILLS.find((s) => s.area === a && !p[s.id]?.mastered);
  const order = area === "reading" ? ["math", "reading"] : ["reading", "math"];
  return (open(order[0]) ?? open(order[1]) ?? SKILLS[Math.floor(Math.random() * SKILLS.length)]).id;
}

export function mission(skill: SkillId): { say: string; pics: string[] } {
  switch (skill) {
    case "rhymes": return { say: "Busca con alguien de tu casa dos palabras que rimen.", pics: ["🐱", "🦆"] };
    case "first-sound": return { say: "Busca en tu casa tres cosas que empiecen como mesa.", pics: ["🍎", "🐵", "✋"] };
    case "vowels": return { say: "Busca en tu casa algo que empiece con a, y algo que empiece con o.", pics: ["🌳", "🐻"] };
    case "syllables": case "words": return { say: "Busca una palabra corta en un libro, y léela con alguien.", pics: ["📖"] };
    case "add": case "subtract": return { say: "Junta diez cosas pequeñas. Quita algunas, y cuenta cuántas quedan.", pics: ["🧦", "🧦", "✏️"] };
    default: return { say: "Cuenta cuántas sillas hay en tu casa, y cuéntaselo a alguien.", pics: ["🪑", "🪑", "🪑"] };
  }
}
