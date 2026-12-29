/**
 * Dos resúmenes al día en vez de avisos sueltos. Solo tres motivos interrumpen
 * (junta por empezar, permiso por vencer, algo pedido desde el teléfono que
 * terminó); todo lo demás espera aquí. Un resumen sin contenido no se manda.
 *
 * Lógica pura arriba; el disco y el reloj entran por `deps`.
 */
import { join } from "node:path";
import { HERMES_HOME } from "../home.js";
import { clipBody, dayKey, type NoticeInput } from "./notices.js";

export interface AjustesAvisos {
  /** "HH:MM", en orden. El último es el cierre del día. */
  resumenes: string[];
  interrumpe: { junta: boolean; permiso: boolean; termino: boolean };
}
export const AJUSTES_DEFECTO: AjustesAvisos = { resumenes: ["12:30", "17:30"], interrumpe: { junta: true, permiso: true, termino: true } };

export interface EnEspera {
  title: string;
  body: string;
  source: NoticeInput["source"];
  at: string;
}
export interface EstadoResumen {
  cola: EnEspera[];
  /** "AAAA-MM-DD|HH:MM" ya resueltos (mandados o vacíos). */
  hechos: string[];
  /** Juntas ya avisadas: título + inicio. */
  juntas: string[];
}
export const ESTADO_VACIO: EstadoResumen = { cola: [], hechos: [], juntas: [] };

/** Pasado este margen el resumen ya no sale solo: lo que había espera al siguiente. */
export const MARGEN_MIN = 180;
export const JUNTA_ANTES_MIN = 10;

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Mezcla un cambio parcial; lo que no se entiende se ignora. */
export function mezclarAjustes(a: AjustesAvisos, raw: unknown): AjustesAvisos {
  const r = (raw ?? {}) as { resumenes?: unknown; interrumpe?: Record<string, unknown> };
  const horas = Array.isArray(r.resumenes) ? [...new Set(r.resumenes.filter((h): h is string => typeof h === "string" && HORA.test(h)))].sort() : null;
  const i = r.interrumpe ?? {};
  const b = (k: keyof AjustesAvisos["interrumpe"]) => (typeof i[k] === "boolean" ? (i[k] as boolean) : a.interrumpe[k]);
  return { resumenes: horas && horas.length >= 1 && horas.length <= 4 ? horas : a.resumenes, interrumpe: { junta: b("junta"), permiso: b("permiso"), termino: b("termino") } };
}

/** Minutos desde la medianoche del dueño. */
export function minutosDe(ahora: Date, tz: string): number {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(ahora);
  const n = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0);
  return n("hour") * 60 + n("minute");
}
const enMinutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));

/** El resumen que toca ahora, si alguno. Con varios atrasados, el último. */
export function tocaResumen(a: AjustesAvisos, hechos: readonly string[], ahora: Date, tz: string): string | null {
  const hoy = dayKey(ahora.toISOString(), tz);
  const m = minutosDe(ahora, tz);
  return a.resumenes.filter((h) => m >= enMinutos(h) && m - enMinutos(h) <= MARGEN_MIN && !hechos.includes(`${hoy}|${h}`)).at(-1) ?? null;
}

/** El próximo resumen: hora y si es hoy. */
export function proximoResumen(a: AjustesAvisos, ahora: Date, tz: string): { hora: string; hoy: boolean } {
  const m = minutosDe(ahora, tz);
  const h = a.resumenes.find((x) => enMinutos(x) > m);
  return h ? { hora: h, hoy: true } : { hora: a.resumenes[0]!, hoy: false };
}

/** Los seguimientos de metas van en el cierre; si el cierre ya pasó cuando llegaron, en el que siga. */
export function vaEn(e: EnEspera, hora: string, a: AjustesAvisos, ahora: Date, tz: string): boolean {
  if (e.source !== "growth" || hora === a.resumenes.at(-1)) return true;
  return dayKey(e.at, tz) !== dayKey(ahora.toISOString(), tz);
}

export function armarResumen(
  items: readonly EnEspera[],
  o: { hora: string; hoy: string; tz: string; decisiones: number; sinFecha: readonly string[] },
): Pick<NoticeInput, "title" | "body"> | null {
  if (!items.length && !o.decisiones && !o.sinFecha.length) return null;
  const partes: string[] = [];
  if (o.decisiones) partes.push(o.decisiones === 1 ? "**Una cosa espera tu decisión.** Está en Ahora." : `**${o.decisiones} cosas esperan tu decisión.** Están en Ahora.`);
  // Primero lo que ya tiene resultado; las preguntas, al final.
  const orden = [...items].sort((a, b) => Number(a.source === "growth") - Number(b.source === "growth"));
  const cabe = Math.max(300, Math.floor(3400 / Math.max(1, items.length)));
  for (const i of orden) partes.push(`**${i.title}**${dayKey(i.at, o.tz) === o.hoy ? "" : " (de ayer)"}\n${clipBody(i.body, cabe)}`);
  if (o.sinFecha.length) partes.push(`**Anotaste sin fecha**\n${o.sinFecha.map((t) => `- ${t}`).join("\n")}\nDime para cuándo, o déjalas así.`);
  const [h, m] = o.hora.split(":").map(Number) as [number, number];
  return { title: `Resumen de las ${h % 12 || 12}:${String(m).padStart(2, "0")}`, body: partes.join("\n\n") };
}

export interface ResumenDeps {
  leerAjustes: () => Promise<AjustesAvisos>;
  leer: () => Promise<EstadoResumen>;
  guardar: (e: EstadoResumen) => Promise<void>;
  ahora: () => Date;
  tz: string;
  enJunta: () => boolean;
  decisiones: () => number;
  sinFecha: () => Promise<string[]>;
  eventos: () => Promise<{ title: string; start: string; allDay?: boolean }[]>;
  mandar: (n: NoticeInput) => Promise<unknown>;
}

export function crearResumen(d: ResumenDeps) {
  let fila: Promise<unknown> = Promise.resolve();
  const enSerie = <T>(fn: () => Promise<T>): Promise<T> => {
    const r = fila.then(fn);
    fila = r.catch(() => undefined);
    return r;
  };
  return {
    /** Lo que no interrumpe espera al resumen que le toca. */
    aplazar: (n: NoticeInput) =>
      enSerie(async () => {
        const e = await d.leer();
        await d.guardar({ ...e, cola: [...e.cola, { title: n.title.trim().slice(0, 120) || "Hermes", body: n.body, source: n.source, at: d.ahora().toISOString() }].slice(-40) });
      }),

    /** Cada minuto. Con una junta en curso nada suena: espera a que termine. */
    vuelta: () =>
      enSerie(async (): Promise<"resumen" | "junta" | null> => {
        if (d.enJunta()) return null;
        const [a, e] = await Promise.all([d.leerAjustes(), d.leer()]);
        const ahora = d.ahora();
        if (a.interrumpe.junta) {
          const j = (await d.eventos()).find((x) => {
            const falta = (Date.parse(x.start) - ahora.getTime()) / 60_000;
            return !x.allDay && falta > 0 && falta <= JUNTA_ANTES_MIN && !e.juntas.includes(`${x.title}|${x.start}`);
          });
          if (j) {
            await d.guardar({ ...e, juntas: [...e.juntas, `${j.title}|${j.start}`].slice(-50) });
            const min = Math.max(1, Math.round((Date.parse(j.start) - ahora.getTime()) / 60_000));
            await d.mandar({ title: `En ${min} min: ${j.title}`, body: "Toca para prepararla o grabarla.", source: "agent", directo: true });
            return "junta";
          }
        }
        const hora = tocaResumen(a, e.hechos, ahora, d.tz);
        if (!hora) return null;
        const hoy = dayKey(ahora.toISOString(), d.tz);
        const van = e.cola.filter((x) => vaEn(x, hora, a, ahora, d.tz));
        const n = armarResumen(van, { hora, hoy, tz: d.tz, decisiones: d.decisiones(), sinFecha: await d.sinFecha() });
        // Todo lo que ya venció hoy queda resuelto: un reinicio a las 6 no manda el del mediodía.
        const pasados = a.resumenes.filter((h) => h <= hora).map((h) => `${hoy}|${h}`);
        await d.guardar({ ...e, cola: e.cola.filter((x) => !van.includes(x)), hechos: [...new Set([...e.hechos, ...pasados])].slice(-30) });
        if (!n) return null;
        await d.mandar({ ...n, source: "brief", directo: true });
        return "resumen";
      }),
  };
}

export const AJUSTES_PATH = join(HERMES_HOME, "phone", "avisos.json");
export const RESUMEN_PATH = join(HERMES_HOME, "phone", "resumen.json");
