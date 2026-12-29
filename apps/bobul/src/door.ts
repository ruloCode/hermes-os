/** La puerta: saber quién va a jugar cuando los niños solo pueden hablar. */
import { norm, sounds } from "./text.ts";

export type Entry = { ids: string[]; event: "start" | "hello" | "story" | "show" };

/** Solo frases cortas: si un adulto nombra al niño en una conversación, no arranca el juego. */
export function whoIs(text: string, kids: { id: string; name: string }[]): Entry | null {
  const t = norm(text);
  const words = t.split(" ");
  if (!t || words.length > 7) return null;
  const is = (w: string, name: string) => sounds(w, name) || (w.length >= 4 && name.startsWith(w));
  const named = kids.filter((k) => { const n = norm(k.name).split(" ")[0]; return words.some((w) => is(w, n)); });
  if (/\bfuncion\b/.test(t)) return { ids: [], event: "show" };
  if (/\b(cuento|historia|aventura)\b/.test(t)) {
    const who = named.length ? named : kids;
    return who.length <= 2 ? { ids: who.map((k) => k.id), event: "story" } : null;
  }
  const event = /\b(hablar|hablemos|habla|pregunt\w*|conversar|contar\w*)\b/.test(t) ? "hello" : "start";
  if (named.length === 2) return { ids: named.map((k) => k.id), event };
  if (kids.length === 2 && /\b(junt[oa]s|los dos|ambos|nosotros)\b/.test(t)) return { ids: kids.map((k) => k.id), event };
  return named.length === 1 ? { ids: [named[0].id], event } : null;
}

/**
 * Con el parlante lejos (la TV), el micrófono alcanza a oír el final de lo que dijo Bobul.
 * Si lo oído empieza con las últimas palabras de Bobul, se quitan; queda lo que dijo el niño.
 */
export function unecho(heard: string, said: string): string {
  const h = heard.split(/\s+/).filter(Boolean), s = norm(said).split(" ").filter(Boolean);
  // La primera palabra puede llegar mocha: también se prueba saltándola.
  for (const skip of [0, 1]) for (let k = Math.min(h.length - skip, s.length, 12); k >= 1; k--) {
    if (skip && k === 1 && h.length > 2) continue;
    if (h.slice(skip, skip + k).every((w, i) => sounds(norm(w), s[s.length - k + i]))) return h.slice(skip + k).join(" ");
  }
  return heard;
}
