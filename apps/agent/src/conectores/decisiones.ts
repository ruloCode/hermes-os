/**
 * Decisiones que sobreviven al turno. Un permiso vence a los pocos minutos y el
 * turno sigue; la petición EXACTA (herramienta + argumentos) queda aquí y el
 * dueño la decide después. Permitir ejecuta eso mismo una sola vez: no se le
 * vuelve a preguntar al modelo.
 *
 * Se marca «ejecutando» en disco ANTES de llamar. Si el proceso muere a mitad,
 * no se repite: se dice que no se sabe si alcanzó a hacerse.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { PermisoPendiente } from "@hermes/shared";
import { HERMES_HOME } from "../home.js";
import { legible } from "./permisos.js";

export const DECISION_MS = 24 * 60 * 60_000;
const GUARDAR_MS = 7 * 24 * 60 * 60_000;

export type EstadoDecision = "espera" | "ejecutando" | "hecha" | "negada" | "caducada" | "fallo" | "dudosa";

export interface Decision {
  id: string;
  frente: string;
  appId: string;
  app: string;
  /** Nombre técnico de la herramienta: lo que se ejecuta. */
  herramienta: string;
  titulo: string;
  descripcion: string;
  args: Record<string, unknown>;
  creada: string;
  caduca: string;
  estado: EstadoDecision;
  detalle?: string;
  /** Lo que el dueño había pedido en ese turno. */
  porque?: string;
}

export type NuevaDecision = Pick<Decision, "frente" | "appId" | "app" | "herramienta" | "titulo" | "descripcion" | "args" | "porque">;
export type Resultado = { ok: boolean; estado: EstadoDecision; detalle: string };

/** Qué había pedido el dueño en el turno que corre. Lo pone quien monta los turnos: importarlos aquí sería un ciclo. */
export const motivo: { de: (frente: string) => string | undefined } = { de: () => undefined };

const CAMPO_FECHA = /start|inicio|fecha|date|when|due|cuando/i;
const FECHA_HORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** Caduca en 24 h, o antes si lo que pide tiene fecha y hora: crear un evento que ya empezó no sirve. */
export function caducidad(args: Record<string, unknown>, ahora: Date): Date {
  let limite = ahora.getTime() + DECISION_MS;
  const mirar = (v: unknown, ruta: string): void => {
    if (typeof v === "string") {
      const t = CAMPO_FECHA.test(ruta) && FECHA_HORA.test(v) ? Date.parse(v) : NaN;
      if (t > ahora.getTime() && t < limite) limite = t;
    } else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) mirar(x, `${ruta}.${k}`);
  };
  mirar(args, "");
  return new Date(limite);
}

export function crearDecisiones(o: { archivo: string; ahora?: () => Date }) {
  const ahora = o.ahora ?? (() => new Date());
  let lista: Decision[] = [];
  try {
    lista = JSON.parse(readFileSync(o.archivo, "utf8")) as Decision[];
  } catch {
    /* primera vez */
  }
  for (const d of lista) {
    if (d.estado === "ejecutando") Object.assign(d, { estado: "dudosa", detalle: `Hermes se reinició mientras lo hacía. Revisa en ${d.app} si quedó.` });
  }

  function guardar(): void {
    mkdirSync(dirname(o.archivo), { recursive: true });
    writeFileSync(`${o.archivo}.tmp`, JSON.stringify(lista, null, 2), { mode: 0o600 });
    renameSync(`${o.archivo}.tmp`, o.archivo);
  }

  function vencer(): void {
    const t = ahora().getTime();
    let cambio = false;
    for (const d of lista) {
      if (d.estado === "espera" && Date.parse(d.caduca) <= t) {
        Object.assign(d, { estado: "caducada", detalle: "Se pasó la hora. No se hizo nada." });
        cambio = true;
      }
    }
    const n = lista.length;
    lista = lista.filter((d) => t - Date.parse(d.creada) < GUARDAR_MS);
    if (cambio || lista.length !== n) guardar();
  }

  return {
    agregar(d: NuevaDecision): Decision {
      vencer();
      // La misma petición dos veces es una sola decisión.
      const igual = lista.find((x) => x.estado === "espera" && x.frente === d.frente && x.appId === d.appId && x.herramienta === d.herramienta && JSON.stringify(x.args) === JSON.stringify(d.args));
      if (igual) return igual;
      const t = ahora();
      const nueva: Decision = { ...d, id: randomUUID(), creada: t.toISOString(), caduca: caducidad(d.args, t).toISOString(), estado: "espera" };
      lista.push(nueva);
      guardar();
      return nueva;
    },
    pendientes(): Decision[] {
      vencer();
      return lista.filter((d) => d.estado === "espera");
    },
    ver: (id: string): Decision | undefined => lista.find((d) => d.id === id),
    /** null = no existe. Un segundo toque devuelve cómo quedó, sin repetir nada. */
    async decidir(id: string, permitir: boolean, ejecutar: (d: Decision) => Promise<{ ok: boolean; detalle: string }>): Promise<Resultado | null> {
      vencer();
      const d = lista.find((x) => x.id === id);
      if (!d) return null;
      const como = (): Resultado => ({ ok: d.estado === "hecha" || d.estado === "negada" || d.estado === "ejecutando", estado: d.estado, detalle: d.detalle ?? "" });
      if (d.estado !== "espera") return como();
      if (!permitir) {
        Object.assign(d, { estado: "negada", detalle: "No se hizo nada." });
        guardar();
        return como();
      }
      d.estado = "ejecutando";
      guardar();
      try {
        const r = await ejecutar(d);
        Object.assign(d, { estado: r.ok ? "hecha" : "fallo", detalle: r.detalle });
      } catch (err) {
        Object.assign(d, { estado: "fallo", detalle: err instanceof Error ? err.message.slice(0, 300) : "Falló sin detalle." });
      }
      guardar();
      return como();
    },
  };
}

/** Lo que ve el teléfono: igual a un permiso vivo, y dice hasta cuándo sirve. */
export const aPermiso = (d: Decision): PermisoPendiente => ({
  id: d.id,
  frente: d.frente,
  app: d.app,
  herramienta: d.titulo,
  descripcion: d.descripcion,
  datos: legible(d.args),
  vence: d.caduca,
});

export const decisiones = crearDecisiones({ archivo: join(HERMES_HOME, "decisiones", "decisiones.json") });
