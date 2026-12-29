/**
 * De los sonidos de una frase a las curvas de la boca. Lógica pura.
 *
 * Los sonidos duran 23-116 ms: saltar de forma en forma tiembla. Cada sonido tira de la boca con una
 * fuerza que crece antes de que suene y se apaga después; la forma es el promedio de los que tiran.
 * El cierre de p, b y m va por aparte, porque un promedio nunca llegaría a cerrar.
 */
export type Mouth = { open: number; wide: number; round: number; closed: number; tongue: number; stress: number };
export type Sound = [phoneme: string, seconds: number];
export type Lips = { duration: number; at: (t: number) => Mouth };

type Shape = { open: number; wide: number; round: number; tongue: number; pull: number };
const REST: Shape = { open: 0, wide: 0.3, round: 0, tongue: 0, pull: 0.6 };
const s = (open: number, wide: number, round: number, pull: number, tongue = 0): Shape => ({ open, wide, round, pull, tongue });

const SHAPES: Record<string, Shape> = {
  a: s(0.92, 0.5, 0, 1), e: s(0.55, 0.8, 0, 1), i: s(0.27, 1, 0, 1), o: s(0.6, 0.1, 0.75, 1), u: s(0.28, 0, 1, 1),
  j: s(0.24, 0.9, 0, 0.6), w: s(0.22, 0, 1, 0.8), f: s(0.12, 0.5, 0, 0.9),
  // Consonantes de lengua: tiran poco, así heredan la vocal vecina.
  l: s(0.32, 0.5, 0, 0.3, 1), n: s(0.22, 0.5, 0, 0.3, 0.8), d: s(0.24, 0.5, 0, 0.3, 0.9), t: s(0.16, 0.5, 0, 0.35, 0.7),
  r: s(0.25, 0.5, 0, 0.3, 0.8), s: s(0.12, 0.7, 0, 0.45), S: s(0.2, 0.2, 0.5, 0.6), k: s(0.28, 0.5, 0, 0.25),
};
const ALIAS: Record<string, string> = {
  ɛ: "e", ɪ: "j", ʊ: "w", ɔ: "o", æ: "a", ɑ: "a", ə: "e", ð: "d", ɾ: "r", ɲ: "n", ŋ: "k", ʎ: "l", θ: "s", z: "s",
  ʃ: "S", ʒ: "S", ʝ: "j", ɟ: "j", ɡ: "k", g: "k", ɣ: "k", x: "k", h: "k", v: "f",
};
const LIPS = new Set(["p", "b", "m", "β"]);
const VOWELS = new Set(["a", "e", "i", "o", "u"]);
const SILENCE = new Set(["^", "$", "_", ".", ",", "!", "?", ";", ":", "¿", "¡"]);
/** Un espacio corto es una unión entre palabras; largo, una pausa. */
const PAUSE = 0.12;
const BEFORE = 0.06;
const AFTER = 0.05;
const CLOSE = 0.045;
const RELEASE = 0.035;
/** La boca va un poco adelante: el ojo tolera que se adelante, no que se atrase. */
const LEAD = 0.015;
const RATE = 120;

type Piece = { start: number; end: number; shape: Shape | null; lips: boolean; stress: boolean };

/** Agrupa los sonidos: la marca de acento y los espacios cortos se suman al sonido siguiente. */
export function pieces(sounds: Sound[]): Piece[] {
  const out: Piece[] = [];
  let t = 0;
  let from: number | null = null;
  let stress = false;
  for (const [p, d] of sounds) {
    const start: number = from ?? t;
    t += d;
    if (p === "ˈ" || p === "ˌ" || p === "ː" || (p === " " && d < PAUSE)) {
      if (p === "ˈ") stress = true;
      from = start;
      continue;
    }
    from = null;
    if (p === " " || SILENCE.has(p)) {
      out.push({ start, end: t, shape: REST, lips: false, stress: false });
      stress = false;
      continue;
    }
    const key = ALIAS[p] ?? p;
    const vowel = VOWELS.has(key);
    const lips = LIPS.has(p);
    out.push({ start, end: t, shape: lips ? null : (SHAPES[key] ?? SHAPES.k), lips, stress: vowel && stress });
    if (vowel) stress = false;
  }
  return out;
}

const ramp = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };

export function lipsFrom(sounds: Sound[]): Lips {
  const list = pieces(sounds);
  const duration = sounds.reduce((a, [, d]) => a + d, 0);
  const n = Math.ceil(duration * RATE) + 2;
  const frames: Mouth[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const m: Mouth = { open: 0, wide: 0, round: 0, closed: 0, tongue: 0, stress: 0 };
    let total = 0;
    for (const p of list) {
      const gap = t < p.start ? (p.start - t) / BEFORE : t > p.end ? (t - p.end) / AFTER : 0;
      if (gap > 4) continue;
      if (p.lips) {
        // Cerrada del todo mientras suena; se suelta rápido, porque la vocal ya está sonando.
        const away = t < p.start ? (p.start - t) / CLOSE : t > p.end ? (t - p.end) / RELEASE : 0;
        m.closed = Math.max(m.closed, ramp(1 - away));
        continue;
      }
      const w = p.shape!.pull * Math.exp(-gap * gap * 1.6);
      const more = p.stress ? 1.2 : 1;
      total += w;
      m.open += w * Math.min(1, p.shape!.open * more);
      m.wide += w * p.shape!.wide;
      m.round += w * p.shape!.round;
      m.tongue += w * p.shape!.tongue;
      if (p.stress) m.stress = Math.max(m.stress, Math.exp(-gap * gap * 0.4));
    }
    if (total > 1e-6) { m.open /= total; m.wide /= total; m.round /= total; m.tongue /= total; }
    else m.wide = REST.wide;
    frames.push(m);
  }
  return {
    duration,
    at(time) {
      const x = Math.min(n - 1.001, Math.max(0, (time + LEAD) * RATE));
      const i = Math.floor(x);
      const f = x - i;
      const a = frames[i], b = frames[i + 1];
      const mix = (k: keyof Mouth) => a[k] + (b[k] - a[k]) * f;
      return { open: mix("open"), wide: mix("wide"), round: mix("round"), closed: mix("closed"), tongue: mix("tongue"), stress: mix("stress") };
    },
  };
}
