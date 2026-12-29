/**
 * Cambios que un agente quiere hacer en una app: esperan el sí del dueño en la
 * conversación. En memoria a propósito: el turno que espera vive en este proceso.
 */
import { randomUUID } from "node:crypto";
import type { PermisoPendiente } from "@hermes/shared";

/** "guardada" = nadie contestó a tiempo y quedó como decisión durable (decisiones.ts). */
export type Respuesta = "si" | "no" | "nadie" | "guardada";
export const PERMISO_MS = 3 * 60_000;

const pendientes = new Map<string, { p: PermisoPendiente; resolver: (r: Respuesta) => void }>();

export function pedirPermiso(d: Omit<PermisoPendiente, "id" | "vence" | "datos"> & { args: Record<string, unknown> }, o: { signal?: AbortSignal; esperaMs?: number; alVencer?: () => void } = {}): Promise<Respuesta> {
  const { args, ...resto } = d;
  const id = randomUUID();
  const espera = o.esperaMs ?? PERMISO_MS;
  return new Promise((listo) => {
    const resolver = (r: Respuesta) => {
      if (!pendientes.delete(id)) return;
      clearTimeout(timer);
      o.signal?.removeEventListener("abort", cortar);
      listo(r);
    };
    const cortar = () => resolver("nadie");
    const vencer = () => {
      if (!pendientes.has(id) || !o.alVencer) return cortar();
      try {
        o.alVencer();
        resolver("guardada");
      } catch (err) {
        console.error("[permisos] no se pudo guardar la decisión:", err);
        cortar();
      }
    };
    const timer = setTimeout(vencer, espera);
    pendientes.set(id, { p: { ...resto, id, datos: legible(args), vence: new Date(Date.now() + espera).toISOString() }, resolver });
    if (o.signal?.aborted) cortar();
    else o.signal?.addEventListener("abort", cortar, { once: true });
  });
}

/** Lo que se aprueba se ve ENTERO: un recorte callado escondería justo lo que importa. */
export function legible(args: Record<string, unknown>): string {
  return Object.entries(args)
    .map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v, null, 2)}`)
    .join("\n");
}

export const permisosDe = (frente: string): PermisoPendiente[] => [...pendientes.values()].map((x) => x.p).filter((p) => p.frente === frente);

export const permisosVivos = (): PermisoPendiente[] => [...pendientes.values()].map((x) => x.p);

/** El turno se detuvo: un sí tardío ya no puede ejecutar nada. */
export function soltarPermisos(frente: string): void {
  for (const x of [...pendientes.values()]) if (x.p.frente === frente) x.resolver("nadie");
}

/** false = ya no esperaba (vencida, respondida o el turno se cortó). */
export function responderPermiso(id: string, permitir: boolean): boolean {
  const x = pendientes.get(id);
  x?.resolver(permitir ? "si" : "no");
  return !!x;
}
