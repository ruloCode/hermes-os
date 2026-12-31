// Crear, abrir y cerrar el candado (apps/agent/src/frentes/candado.ts).

import { paseActual, ponerPase } from "./candado";
import { hermesFetch, hermesGet } from "./hermes";

export const estadoCandado = () => hermesGet<{ hayClave: boolean; abierto: boolean; finanzas?: boolean }>("/candado");

/** null = quedó abierto; si no, por qué no. */
async function pedir(ruta: string, cuerpo: Record<string, string>): Promise<string | null> {
  try {
    const res = await hermesFetch(ruta, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
    const j = (await res.json().catch(() => null)) as { ok?: boolean; pase?: string; vence?: number; error?: string } | null;
    if (!j?.ok || !j.pase) return j?.error ?? `El agente respondió ${res.status}.`;
    ponerPase({ pase: j.pase, vence: j.vence ?? Date.now() });
    return null;
  } catch {
    return "El agente no contesta.";
  }
}
export const crearClave = (clave: string) => pedir("/candado", { clave });
export const abrirCandado = (clave: string) => pedir("/candado/abrir", { clave });
export const cambiarClave = (actual: string, nueva: string) => pedir("/candado/cambiar", { actual, nueva });

export function cerrarCandado(): void {
  if (!paseActual()) return;
  // La petición sale con el pase puesto; aquí se olvida sin esperar respuesta.
  void hermesFetch("/candado/cerrar", { method: "POST" }).catch(() => undefined);
  ponerPase(null);
}

/** Hubo uso: corre el vencimiento. Un corte de red no bloquea; un rechazo sí. */
export async function seguirAbierto(): Promise<void> {
  const antes = paseActual();
  if (!antes) return;
  const res = await hermesFetch("/candado/seguir", { method: "POST" }).catch(() => null);
  if (!res || paseActual()?.pase !== antes.pase) return;
  if (res.status === 423) return ponerPase(null);
  const j = (await res.json().catch(() => null)) as { vence?: number } | null;
  if (j?.vence) ponerPase({ pase: antes.pase, vence: j.vence });
}
