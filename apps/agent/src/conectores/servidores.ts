/** El servidor de un agente (frentes/servidor.ts) visto como conector: qué corre allá, ahora. */
import type { BloqueConector, Frente, FrenteServidor } from "@hermes/shared";
import { argsSsh, correrSsh, type Correr } from "../frentes/servidor.js";
import { PermisoRechazado, type Conector } from "./registro.js";

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const frase = (s: string) => s.replace(/_/g, " ").replace(/\bsesion\b/, "sesión").replace(/^./, (c) => c.toUpperCase());

const UNIDAD: Record<string, [string, string]> = { second: ["segundo", "segundos"], minute: ["minuto", "minutos"], hour: ["hora", "horas"], day: ["día", "días"], week: ["semana", "semanas"], month: ["mes", "meses"] };
/** Docker dice «Up 7 days (healthy)»: aquí, desde hace cuánto está encendido. */
function encendido(v: string): string | undefined {
  const m = /^up (\d+) (second|minute|hour|day|week|month)s?\b/i.exec(v);
  if (m) return `Encendido hace ${m[1]} ${UNIDAD[m[2].toLowerCase()][m[1] === "1" ? 0 : 1]}`;
  return /^(active|running)$/i.test(v) ? undefined : v;
}

/** `estado` responde JSON: {servicios: {nombre: texto}, bots: {nombre: {estado, fin, alerta…}}}. Lo que no se reconoce, se omite. */
export function bloquesDeEstado(texto: string): BloqueConector[] {
  let j: Record<string, unknown>;
  try {
    j = obj(JSON.parse(texto));
  } catch {
    return [];
  }
  const out: BloqueConector[] = [];
  const servicios = Object.entries(obj(j.servicios)).filter((x): x is [string, string] => typeof x[1] === "string");
  if (servicios.length) {
    out.push({
      titulo: "Servicios",
      filas: servicios.map(([nombre, v]) => {
        const arriba = /^(up\b|active|running)/i.test(v) && !/unhealthy/i.test(v);
        return { nombre, valor: arriba ? "Funciona" : "Revisar", tono: arriba ? "bien" : "mal", mas: encendido(v) };
      }),
    });
  }
  const bots = Object.entries(obj(j.bots)).map(([nombre, v]) => ({ nombre, b: obj(v) })).filter((x) => typeof x.b.estado === "string");
  if (bots.length) {
    out.push({
      titulo: "Última corrida de cada bot",
      filas: bots.map(({ nombre, b }) => {
        const estado = String(b.estado);
        const mal = b.alerta === true || /rechazad|error|fall/.test(estado);
        const bien = estado === "ok" || estado.startsWith("sin_");
        return { nombre, valor: frase(estado), tono: mal ? "mal" : bien ? "bien" : "aviso", ...(typeof b.fin === "string" ? { mas: b.fin } : {}) };
      }),
    });
  }
  return out;
}

/** `version` responde «servicio: igual a main» por línea. */
export function bloqueDeVersion(texto: string): BloqueConector | null {
  const main = /^main ([0-9a-f]{40})$/m.exec(texto)?.[1];
  const filas = [...texto.matchAll(/^([a-z][a-z0-9-]*): (.+)$/gm)].map(([, nombre, v]) => {
    const igual = v === "igual a main";
    const n = /^(\d+) archivos/.exec(v)?.[1];
    return { nombre, valor: igual ? "Al día" : n ? `${n} ${n === "1" ? "archivo distinto" : "archivos distintos"}` : v, tono: igual ? ("bien" as const) : ("aviso" as const) };
  });
  return main && filas.length ? { titulo: "Versión instalada", nota: `Comparada con el último main que le enviaste, ${main.slice(0, 7)}.`, filas } : null;
}

export function conectorDeServidor(f: Frente, s: FrenteServidor, correr: Correr = correrSsh): Conector {
  let bloques: BloqueConector[] = [];
  const verbos = new Set(s.acciones.map((a) => a.split(" ")[0]));
  const cambia = new Set(s.cambios ?? []);
  return {
    id: `servidor-${f.id}`,
    nombre: s.nombre,
    resumen: `Lo opera el agente ${f.nombre}`,
    categoria: "servidores",
    conectar: null,
    puede: s.acciones.map((a) => ({ texto: a, escribe: cambia.has(a.split(" ")[0]) })),
    // Cada prueba queda en el registro del servidor: sola, una por hora. «Comprobar ahora» la adelanta.
    frenoMs: 60 * 60_000,
    falta: () => null,
    agentes: () => [f.id],
    bloques: () => bloques,
    async probar() {
      const r = await correr(argsSsh(s, "estado"));
      if (r.codigo === 255 && /permission denied/i.test(r.texto)) throw new PermisoRechazado("El servidor no acepta la llave del agente. Hay que instalarla allá.");
      if (r.codigo) throw new Error(r.codigo === 255 ? "No hubo conexión con el servidor." : r.texto.slice(0, 200));
      const v = verbos.has("version") ? await correr(argsSsh(s, "version")) : null;
      const version = v?.codigo === 0 ? bloqueDeVersion(v.texto) : null;
      bloques = [...bloquesDeEstado(r.texto), ...(version ? [version] : [])];
      return `${s.usuario} en ${s.host}`;
    },
  };
}
