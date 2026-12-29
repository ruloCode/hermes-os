/**
 * Chat de una junta y copia de su transcripción — la parte pura.
 *
 * El modelo cita lo que se dijo con su minuto, `[12:34]`. Ese minuto es lo que
 * une la respuesta con la transcripción: la web lo vuelve un botón que lleva a
 * la línea, y solo si de verdad hay una línea ahí.
 */
import type { LiveSegment } from "./types.js";

export interface JuntaChatMessage {
  id: string;
  role: "user" | "hermes";
  text: string;
  /** ISO de cuándo se escribió. */
  at: string;
  /** Ms desde el inicio de la junta (solo lo preguntado en vivo). */
  atMs?: number;
  /** De qué línea o ayuda se está preguntando. */
  quote?: string;
  /** Ausente = lista. `stopped` conserva lo que alcanzó a decir. */
  status?: "writing" | "error" | "stopped";
}

/** Lo que baja por el WS de la junta, y por la respuesta de un acta. */
export type JuntaChatEvent =
  /** Crea el mensaje o lo reemplaza (misma id). */
  | { type: "chat_message"; message: JuntaChatMessage }
  | { type: "chat_delta"; id: string; text: string };

export const JUNTA_CHAT_MAX_CHARS = 4_000;
export const JUNTA_QUOTE_MAX_CHARS = 600;

/** Aplica un evento a la lista. Un delta de un mensaje que no está se ignora. */
export function applyJuntaChat(list: JuntaChatMessage[], ev: JuntaChatEvent): JuntaChatMessage[] {
  const id = ev.type === "chat_message" ? ev.message.id : ev.id;
  const i = list.findIndex((m) => m.id === id);
  if (ev.type === "chat_message") {
    if (i === -1) return [...list, ev.message];
    return list.map((m, k) => (k === i ? ev.message : m));
  }
  return i === -1 ? list : list.map((m, k) => (k === i ? { ...m, text: m.text + ev.text } : m));
}

/** Preguntas de un toque: lo que se lee en el botón y lo que se le pide. */
export interface QuickAsk {
  id: string;
  label: string;
  ask: string;
}

export const QUICK_LIVE: QuickAsk[] = [
  { id: "aldia", label: "Ponme al día", ask: "Ponme al día: de qué se ha hablado y en qué vamos ahora mismo." },
  { id: "decidido", label: "Qué se decidió", ask: "¿Qué se ha decidido hasta ahora?" },
  { id: "abierto", label: "Qué quedó abierto", ask: "¿Qué temas o preguntas siguen abiertos, sin dueño o sin fecha?" },
  { id: "metoca", label: "Qué me toca", ask: "¿Qué me toca hacer a mí según lo hablado?" },
];

export const QUICK_DONE: QuickAsk[] = [
  { id: "correo", label: "Correo de seguimiento", ask: "Escríbeme el correo de seguimiento de esta junta, listo para enviar." },
  { id: "metoca", label: "Qué me toca", ask: "¿Qué me toca hacer a mí según lo hablado?" },
  { id: "abierto", label: "Qué quedó abierto", ask: "¿Qué temas o preguntas quedaron abiertos, sin dueño o sin fecha?" },
];

/** mm:ss, o h:mm:ss desde la primera hora. */
export function juntaClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(total / 3600);
  const rest = `${p(Math.floor((total % 3600) / 60))}:${p(total % 60)}`;
  return h ? `${h}:${rest}` : rest;
}

/** «12:34», «[1:02:03]» → ms. null si no es una hora de junta. */
export function parseJuntaClock(raw: string): number | null {
  const m = /^\[?(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)\]?$/.exec(raw.trim());
  if (!m) return null;
  if (m[1] !== undefined && Number(m[2]) > 59) return null;
  return (Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000;
}

/**
 * La línea que se estaba diciendo en ese minuto: la última que ya había
 * empezado (con 1 s de holgura, porque la cita no trae décimas). null si el
 * minuto cae fuera de lo transcrito.
 */
export function segmentAt(segments: LiveSegment[], ms: number): LiveSegment | null {
  let best: LiveSegment | null = null;
  let end = 0;
  for (const s of segments) {
    if (!s.text.trim()) continue;
    end = Math.max(end, s.endMs, s.startMs);
    if (s.startMs <= ms + 1_000 && (!best || s.startMs >= best.startMs)) best = s;
  }
  return best && ms <= end + 1_000 ? best : null;
}

/** «Hablante 1», «Hablante 2»… por orden de aparición, salvo que tenga nombre. */
export function juntaSpeakerNamer(segments: LiveSegment[], names: Record<string, string>): (label: string) => string {
  const order = new Map<string, number>();
  for (const s of segments) if (s.speaker !== "UNKNOWN" && !order.has(s.speaker)) order.set(s.speaker, order.size + 1);
  return (label) => names[label]?.trim() || `Hablante ${order.get(label) ?? "?"}`;
}

export interface TranscriptTextInput {
  segments: LiveSegment[];
  nameOf: (label: string) => string;
  title?: string | null;
  project?: string | null;
  /** Ya con formato («29 dic 2026, 10:00 a. m.»). */
  date?: string | null;
  /** Solo desde este ms de la junta. */
  sinceMs?: number;
}

/**
 * La transcripción como texto para pegar en otro lado. Incluye lo que se está
 * diciendo (aún sin cerrar): quien copia quiere hasta este segundo. Lo seguido
 * de la misma persona va junto. "" si no hay nada.
 */
export function transcriptText(p: TranscriptTextInput): string {
  const since = Math.max(0, p.sinceMs ?? 0);
  const rows = p.segments
    .filter((s) => s.text.trim() && (since === 0 || Math.max(s.endMs, s.startMs) >= since))
    .sort((a, b) => a.startMs - b.startMs);
  if (!rows.length) return "";
  const turns: { speaker: string; startMs: number; text: string }[] = [];
  for (const s of rows) {
    const last = turns[turns.length - 1];
    if (last && last.speaker === s.speaker) last.text += ` ${s.text.trim()}`;
    else turns.push({ speaker: s.speaker, startMs: s.startMs, text: s.text.trim() });
  }
  const until = Math.max(...rows.map((s) => Math.max(s.endMs, s.startMs)));
  const head = [
    p.title?.trim(),
    [p.project?.trim(), p.date?.trim()].filter(Boolean).join(", "),
    since > 0 ? `Del minuto ${juntaClock(since)} al ${juntaClock(until)}` : `Hasta el minuto ${juntaClock(until)}`,
  ].filter(Boolean);
  return `${head.join("\n")}\n\n${turns.map((t) => `[${juntaClock(t.startMs)}] ${p.nameOf(t.speaker)}: ${t.text}`).join("\n\n")}\n`;
}
