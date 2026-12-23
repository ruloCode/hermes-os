/**
 * Registro de conectores: qué hay, si funciona y cuándo se probó. Probar es una
 * lectura barata con freno; un permiso rechazado queda quieto hasta que alguien
 * lo reconecte (`olvidar`).
 */
import type { ConectorView, EstadoConector } from "@hermes/shared";

/** El servicio respondió que NO: insistir no sirve. Cualquier otro error es «caído». */
export class PermisoRechazado extends Error {}

export interface Conector extends Pick<ConectorView, "id" | "nombre" | "resumen" | "puede" | "conectar"> {
  /** null = listo para probar; texto = qué falta; "oculto" = en esta máquina no aplica. */
  falta(): string | null | "oculto" | Promise<string | null | "oculto">;
  /** Lanza si no funciona; devuelve algo que valga la pena decir (la cuenta) o null. */
  probar(): Promise<string | null>;
  frenoMs?: number;
  autorizando?(): boolean;
}

type Prueba = { estado: EstadoConector; detalle: string | null; atMs: number };

export const FRENO_MS = 10 * 60_000;

export function crearRegistro(conectores: Conector[], o: { now?: () => number; limiteMs?: number } = {}) {
  const now = o.now ?? Date.now;
  const limite = o.limiteMs ?? 10_000;
  const pruebas = new Map<string, Prueba>();
  const enCurso = new Map<string, Promise<Prueba>>();

  async function correr(c: Conector): Promise<Prueba> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const detalle = await Promise.race([
        c.probar(),
        new Promise<never>((_, mal) => {
          timer = setTimeout(() => mal(new Error("No respondió a tiempo.")), limite);
        }),
      ]);
      return { estado: "bien", detalle, atMs: now() };
    } catch (err) {
      return { estado: err instanceof PermisoRechazado ? "atencion" : "caido", detalle: err instanceof Error ? err.message : String(err), atMs: now() };
    } finally {
      clearTimeout(timer);
    }
  }

  function prueba(c: Conector): Prueba | Promise<Prueba> {
    const p = pruebas.get(c.id);
    if (p && (p.estado === "atencion" || now() - p.atMs < (c.frenoMs ?? FRENO_MS))) return p;
    let job = enCurso.get(c.id);
    if (!job) {
      job = correr(c).then((r) => {
        // Si se olvidó a mitad (se reconectó), este resultado ya es viejo.
        if (enCurso.get(c.id) === job) {
          pruebas.set(c.id, r);
          enCurso.delete(c.id);
        }
        return r;
      });
      enCurso.set(c.id, job);
    }
    return job;
  }

  return {
    async ver(): Promise<ConectorView[]> {
      const vistas = await Promise.all(
        conectores.map(async (c): Promise<ConectorView | null> => {
          const falta = await c.falta();
          if (falta === "oculto") return null;
          const p = falta ? null : await prueba(c);
          return {
            id: c.id,
            nombre: c.nombre,
            resumen: c.resumen,
            puede: c.puede,
            conectar: c.conectar,
            estado: p?.estado ?? "sin-configurar",
            detalle: p ? p.detalle : falta,
            comprobado: p ? new Date(p.atMs).toISOString() : null,
            autorizando: c.autorizando?.() ?? false,
          };
        }),
      );
      return vistas.filter((v) => v !== null);
    },
    /** La próxima lectura vuelve a probar. false = no existe. */
    olvidar(id: string): boolean {
      pruebas.delete(id);
      enCurso.delete(id);
      return conectores.some((c) => c.id === id);
    },
  };
}
