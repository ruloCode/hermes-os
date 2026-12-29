/**
 * Turnos y cola de cada agente. Corren aquí y no en la ventana: cerrarla, o
 * abrir otra en otra Mac, no corta ni repite nada.
 *
 * La cola está en disco con el mensaje en curso. Tras un reinicio vuelve EN
 * PAUSA: ejecutarla sola podría hacer dos veces un cambio que ya se hizo.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { COLA_MAX, TURNO_VACIO, aplicarEvento, mensajeDe, respondiendo, type EstadoTurno, type EventoTurno, type MensajeEnCola, type TurnoVivo } from "@hermes/shared";

export interface FinTurno {
  segundos: number;
  detenido: boolean;
}
/** Responde un mensaje contando lo que pasa por `emitir`. Lanza si no se pudo. */
export type Correr = (frente: string, m: MensajeEnCola, emitir: (ev: EventoTurno) => void, signal: AbortSignal) => Promise<void>;
/** Deja el turno en la conversación. Con `error`, es uno que se abandonó sin respuesta. */
export type Guardar = (frente: string, t: TurnoVivo, fin: FinTurno) => Promise<void>;
export type Oyente = (frente: string, ev: EventoTurno) => void;

interface Agente {
  estado: EstadoTurno;
  abort: AbortController | null;
  /** Al cortar, sigue con la cola (se adelantó un mensaje). */
  seguir: boolean;
}

export function crearTurnos(o: { correr: Correr; guardar: Guardar; archivo: string }) {
  const agentes = new Map<string, Agente>();
  const oyentes = new Set<Oyente>();
  const vistos = new Set<string>();

  try {
    for (const [f, cola] of Object.entries(JSON.parse(readFileSync(o.archivo, "utf8")) as Record<string, MensajeEnCola[]>)) {
      for (const m of cola) vistos.add(m.id);
      if (cola.length) agentes.set(f, { estado: { turno: null, cola }, abort: null, seguir: false });
    }
  } catch {
    /* primera vez */
  }

  const de = (f: string): Agente => {
    let a = agentes.get(f);
    if (!a) agentes.set(f, (a = { estado: TURNO_VACIO, abort: null, seguir: false }));
    return a;
  };

  function persistir(): void {
    const out: Record<string, MensajeEnCola[]> = {};
    for (const [f, { estado }] of agentes) {
      const t = estado.turno;
      const lista = [...(t ? [mensajeDe(t)] : []), ...estado.cola];
      if (lista.length) out[f] = lista;
    }
    try {
      mkdirSync(dirname(o.archivo), { recursive: true });
      writeFileSync(`${o.archivo}.tmp`, JSON.stringify(out), { mode: 0o600 });
      renameSync(`${o.archivo}.tmp`, o.archivo);
    } catch (err) {
      console.error("[turnos] no se pudo guardar la cola:", err);
    }
  }

  function emitir(f: string, ev: EventoTurno): void {
    const a = de(f);
    a.estado = aplicarEvento(a.estado, ev);
    if (ev.k === "estado" || ev.k === "cola" || ev.k === "fin") persistir();
    for (const oir of oyentes) oir(f, ev);
  }

  async function iniciar(f: string, m: MensajeEnCola, cola: MensajeEnCola[]): Promise<void> {
    const a = de(f);
    const previo = a.estado.turno;
    const abort = new AbortController();
    a.abort = abort;
    a.seguir = false;
    const inicio = Date.now();
    emitir(f, { k: "estado", estado: { turno: { ...m, ts: new Date().toISOString(), respuesta: "", proceso: [], imagenes: [] }, cola } });
    // El que falló y no se reintentó queda en la conversación: se preguntó y no se respondió.
    if (previo?.error && previo.id !== m.id) await o.guardar(f, previo, { segundos: 0, detenido: false }).catch((err) => console.error("[turnos]", err));
    let error: string | null = null;
    try {
      await o.correr(f, m, (ev) => a.abort === abort && emitir(f, ev), abort.signal);
    } catch (err) {
      if (!abort.signal.aborted) error = err instanceof Error ? err.message : String(err);
    }
    if (error) {
      a.abort = null;
      return emitir(f, { k: "error", error });
    }
    const fin = { segundos: Math.round((Date.now() - inicio) / 1000), detenido: abort.signal.aborted };
    await o.guardar(f, a.estado.turno!, fin).catch((err) => console.error("[turnos] no se pudo guardar la respuesta:", err));
    a.abort = null;
    emitir(f, { k: "fin", id: m.id, ...fin });
    if (!fin.detenido || a.seguir) siguiente(f);
  }

  function siguiente(f: string): boolean {
    const a = de(f);
    const [m, ...resto] = a.estado.cola;
    if (a.abort || !m) return false;
    void iniciar(f, m, resto);
    return true;
  }

  return {
    /** Foto de todos los agentes con algo en marcha o esperando. */
    estados: (): Record<string, EstadoTurno> => Object.fromEntries([...agentes].filter(([, a]) => a.estado.turno || a.estado.cola.length).map(([f, a]) => [f, a.estado])),
    oir(fn: Oyente): () => void {
      oyentes.add(fn);
      return () => void oyentes.delete(fn);
    },
    /** null = aceptado (o repetido); texto = por qué no. */
    enviar(f: string, m: MensajeEnCola): string | null {
      if (vistos.has(m.id)) return null;
      const a = de(f);
      if (a.abort && a.estado.cola.length >= COLA_MAX) return `Ya hay ${COLA_MAX} mensajes en cola.`;
      vistos.add(m.id);
      if (vistos.size > 500) vistos.delete(vistos.values().next().value!);
      if (a.abort) emitir(f, { k: "cola", cola: [...a.estado.cola, m] });
      // Con la cola en pausa, lo que se acaba de escribir va primero y la cola sigue detrás.
      else void iniciar(f, m, a.estado.cola);
      return null;
    },
    detener(f: string): boolean {
      const a = de(f);
      a.abort?.abort();
      return !!a.abort;
    },
    seguir: siguiente,
    reintentar(f: string): boolean {
      const { estado, abort } = de(f);
      const t = estado.turno;
      if (abort || !t?.error) return false;
      void iniciar(f, { ...mensajeDe(t), ts: new Date().toISOString() }, estado.cola);
      return true;
    },
    quitar(f: string, id: string): MensajeEnCola | null {
      const { cola } = de(f).estado;
      const m = cola.find((x) => x.id === id) ?? null;
      if (m) emitir(f, { k: "cola", cola: cola.filter((x) => x.id !== id) });
      return m;
    },
    /** Lo pone primero y corta lo que corre para empezarlo ya. */
    adelantar(f: string, id: string): boolean {
      const a = de(f);
      const m = a.estado.cola.find((x) => x.id === id);
      if (!m) return false;
      emitir(f, { k: "cola", cola: [m, ...a.estado.cola.filter((x) => x.id !== id)] });
      if (!a.abort) return siguiente(f);
      a.seguir = true;
      a.abort.abort();
      return true;
    },
    ocupado: (f: string): boolean => respondiendo(de(f).estado),
  };
}

export type Turnos = ReturnType<typeof crearTurnos>;
