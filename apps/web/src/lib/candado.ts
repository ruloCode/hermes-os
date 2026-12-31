// El pase que deja la clave de un agente con candado. Vive solo en memoria:
// recargar o cerrar la ventana lo pierde, y el agente lo vence a los 10 min.

export interface Pase {
  pase: string;
  vence: number;
}

let actual: Pase | null = null;
const oyentes = new Set<() => void>();

export const paseActual = (): Pase | null => actual;
export function ponerPase(p: Pase | null): void {
  actual = p;
  for (const f of oyentes) f();
}
export function oirPase(f: () => void): () => void {
  oyentes.add(f);
  return () => void oyentes.delete(f);
}
