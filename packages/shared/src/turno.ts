/**
 * El turno que un agente está respondiendo y lo que espera detrás. Vive en el
 * agente; cada ventana lo sigue por eventos. `aplicarEvento` es la única forma
 * de cambiarlo, en los dos lados: así no pueden mostrar cosas distintas.
 */
import type { Adjunto } from "./frentes.js";

/** Lo que pasó antes de la respuesta, en orden. */
export type PasoProceso = { t: "idea"; texto: string } | { t: "paso"; name: string; target?: string };

export interface MensajeEnCola {
  id: string;
  texto: string;
  adjuntos: Adjunto[];
  /** Sin él, el modelo automático. */
  modelo?: string;
  /** De dónde se envió. Sin él, la Mac. Decide qué puede hacer el turno aunque corra más tarde. */
  desde?: "telefono" | "telefono-finanzas" | "mac-cerrada";
  ts: string;
}

/** El mensaje solo, sin lo que se respondió. */
export const mensajeDe = (m: MensajeEnCola): MensajeEnCola => ({
  id: m.id,
  texto: m.texto,
  adjuntos: m.adjuntos,
  ts: m.ts,
  ...(m.modelo ? { modelo: m.modelo } : {}),
  ...(m.desde ? { desde: m.desde } : {}),
});

/** Imágenes que se están haciendo: dice qué forma tendrán, para guardarles el lugar. */
export interface Creando {
  formato: string;
  cantidad: number;
  ts: string;
}

export interface TurnoVivo extends MensajeEnCola {
  respuesta: string;
  proceso: PasoProceso[];
  imagenes: Adjunto[];
  creando?: Creando;
  /** No terminó: se queda a la vista para volver a intentarlo. */
  error?: string;
}

/** Hay cola y no hay turno corriendo = está en pausa. */
export interface EstadoTurno {
  turno: TurnoVivo | null;
  cola: MensajeEnCola[];
}

export type EventoTurno =
  | { k: "estado"; estado: EstadoTurno }
  | { k: "cola"; cola: MensajeEnCola[] }
  | { k: "texto"; d: string }
  /** `nueva` abre una idea aparte. */
  | { k: "idea"; d: string; nueva: boolean }
  /** La idea que está en la posición `n` del proceso, ya en español. */
  | { k: "traducida"; n: number; texto: string }
  | { k: "paso"; name: string; target?: string }
  | { k: "imagen"; a: Adjunto }
  | { k: "creando"; que: Creando | null }
  | { k: "error"; error: string }
  /** Ya está guardado en la conversación. */
  | { k: "fin"; id: string; segundos: number; detenido: boolean };

export const COLA_MAX = 20;
export const TURNO_VACIO: EstadoTurno = { turno: null, cola: [] };
export const respondiendo = (e: EstadoTurno | undefined): boolean => !!e?.turno && !e.turno.error;

export function aplicarEvento(e: EstadoTurno, ev: EventoTurno): EstadoTurno {
  if (ev.k === "estado") return ev.estado;
  if (ev.k === "cola") return { ...e, cola: ev.cola };
  const t = e.turno;
  if (!t) return e;
  const con = (x: Partial<TurnoVivo>): EstadoTurno => ({ ...e, turno: { ...t, ...x } });
  switch (ev.k) {
    case "texto":
      return con({ respuesta: t.respuesta + ev.d });
    case "idea": {
      const ult = t.proceso.at(-1);
      if (ult?.t === "idea" && !ev.nueva) return con({ proceso: [...t.proceso.slice(0, -1), { t: "idea", texto: ult.texto + ev.d }] });
      return con({ proceso: [...t.proceso, { t: "idea", texto: ev.d }] });
    }
    case "traducida":
      return t.proceso[ev.n]?.t === "idea" ? con({ proceso: t.proceso.map((p, i) => (i === ev.n ? { t: "idea", texto: ev.texto } : p)) }) : e;
    case "paso":
      return con({ proceso: [...t.proceso, { t: "paso", name: ev.name, ...(ev.target ? { target: ev.target } : {}) }] });
    case "imagen":
      return con({ imagenes: [...t.imagenes, ev.a] });
    case "creando":
      return con({ creando: ev.que ?? undefined });
    case "error":
      return con({ error: ev.error, creando: undefined });
    case "fin":
      return t.id === ev.id ? { ...e, turno: null } : e;
  }
}

/** Por las palabras más comunes de cada idioma; en la duda, no. */
export function pareceIngles(texto: string): boolean {
  const cuenta = (re: RegExp) => texto.match(re)?.length ?? 0;
  const en = cuenta(/\b(the|and|to|of|is|for|with|that|this|it|i|i'm|i'll|my|user|which|from|are)\b/gi);
  const es = cuenta(/\b(el|la|los|las|de|que|y|en|para|con|un|una|es|por|se|lo|voy|del)\b/gi);
  return en >= 2 && en > es;
}

/** Lo que se guarda con la respuesta: los pasos completos y las ideas hasta `max` letras. */
export function recortarProceso(p: PasoProceso[], max = 6_000): PasoProceso[] {
  let quedan = max;
  return p.flatMap((x): PasoProceso[] => {
    if (x.t === "paso") return [x];
    const texto = x.texto.trim();
    if (!texto || quedan <= 0) return [];
    const corto = texto.length > quedan ? `${texto.slice(0, quedan)}…` : texto;
    quedan -= texto.length;
    return [{ t: "idea", texto: corto }];
  });
}
