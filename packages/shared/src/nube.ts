/** Tareas que corren en el servidor propio en la nube (docs/contexto/nube.md). */
export type EstadoTareaNube = "en_espera" | "corriendo" | "lista" | "fallo" | "detenida";

export interface PasoNube {
  at: number;
  /** `texto` = lo que dijo el agente; `accion` = lo que hizo. */
  tipo: "texto" | "accion";
  texto: string;
}

export interface TareaNube {
  id: string;
  repo: string;
  rama?: string | null;
  pedido: string;
  estado: EstadoTareaNube;
  creadaAt: number;
  inicioAt?: number;
  finAt?: number;
  pasos: PasoNube[];
  resumen?: string;
  archivos?: string[];
  modelo?: string;
  turnos?: number;
  parche?: string;
  parcheCortado?: boolean;
  /** La vuelta anterior de esta misma tarea, y la primera de todas. Sin `hilo`, ella es la primera. */
  sigue?: string | null;
  hilo?: string;
  /** Lo que dio la comprobación del repo al terminar. Sin ella, ese repo no tiene una o no hubo cambios. */
  comprobacion?: { ok: boolean; comando: string; salida?: string };
  /** La entrega en GitHub, que solo empieza cuando el dueño la aprueba. */
  pr?: EntregaNube;
}

export interface EntregaNube {
  estado: "enviando" | "listo" | "fallo";
  at: number;
  url?: string;
  numero?: number;
  rama?: string;
  error?: string;
}

export interface ServidorNube {
  at: number;
  tarea: string | null;
  /** Todas las que corren ahora y cuántas caben a la vez. */
  tareas?: string[];
  maximo?: number;
  memoriaMb: number;
  memoriaTotalMb: number;
  nucleos: number;
  carga: number;
  encendidoS: number;
  /** Cómo se entra a Hermes en el servidor. Sin él, no está instalado. `enlace`: para autorizarlo una vez; `direccion`: donde ya responde. */
  entrada?: { enlace?: string; direccion?: string };
  /** Cuándo se guardó y se comprobó la última copia de lo que Hermes sabe allá. */
  respaldoAt?: number;
}

export interface RepoNube {
  repo: string;
  rama?: string;
  /** Lo que se corre en el servidor antes de mostrar los cambios. */
  comprobar?: string;
}

export type NubeVista =
  | { ok: true; configurada: false }
  | { ok: true; configurada: true; servidor: ServidorNube | null; repos: RepoNube[]; tareas: TareaNube[]; ahora: number }
  | { ok: false; error: string };

/** El servidor reporta cada 10-15 s: con más de esto sin noticias no se puede decir que esté vivo. */
export const NUBE_SIN_NOTICIAS_MS = 60_000;

export const nubeViva = (s: ServidorNube | null, ahora: number): boolean => !!s && ahora - s.at < NUBE_SIN_NOTICIAS_MS;

export const tareaAbierta = (t: Pick<TareaNube, "estado">): boolean => t.estado === "corriendo" || t.estado === "en_espera";

/** Una tarea con todas sus vueltas, de la primera a la última. */
export interface HiloNube {
  id: string;
  vueltas: TareaNube[];
  ultima: TareaNube;
  /** El pull request que ya existe, aunque lo haya abierto una vuelta anterior. */
  pr?: EntregaNube;
}

export const hiloDe = (t: Pick<TareaNube, "id" | "hilo">): string => t.hilo ?? t.id;

/** Junta las vueltas de cada tarea. Primero la que se movió de última. El id empieza por la fecha: su orden es el del tiempo. */
export function hilosDeNube(tareas: TareaNube[]): HiloNube[] {
  const porHilo = new Map<string, TareaNube[]>();
  for (const t of tareas) porHilo.set(hiloDe(t), [...(porHilo.get(hiloDe(t)) ?? []), t]);
  return [...porHilo]
    .map(([id, suyas]) => {
      const vueltas = suyas.sort((a, b) => a.id.localeCompare(b.id));
      const pr = [...vueltas].reverse().find((t) => t.pr?.estado === "listo")?.pr;
      return { id, vueltas, ultima: vueltas[vueltas.length - 1]!, ...(pr ? { pr } : {}) };
    })
    .sort((a, b) => b.ultima.id.localeCompare(a.ultima.id));
}

/** Motivo por el que no se puede entregar en GitHub, o null si está bien. Título y texto quedan publicados. */
export function errorDeEntrega(t: Pick<TareaNube, "estado" | "parche" | "pr"> | null, titulo: unknown, texto: unknown): string | null {
  if (!t) return "No existe esa tarea.";
  if (tareaAbierta(t)) return "La tarea todavía no termina.";
  if (!t.parche || t.estado === "detenida") return "Esa tarea no tiene cambios para entregar.";
  if (t.pr?.estado === "listo") return "Ya tiene pull request.";
  if (t.pr?.estado === "enviando") return "Ya se está entregando.";
  if (typeof titulo !== "string" || !titulo.trim()) return "Falta el título.";
  if (titulo.length > 200) return "El título es muy largo: máximo 200 caracteres.";
  if (typeof texto !== "string" || texto.length > 20_000) return "La descripción es muy larga.";
  return null;
}

/** Motivo por el que no se puede mandar, o null si está bien. */
export function errorDePedido(repo: unknown, pedido: unknown, repos: RepoNube[]): string | null {
  if (typeof repo !== "string" || !repos.some((r) => r.repo === repo)) return "Ese repo no está en la lista de la nube.";
  if (typeof pedido !== "string" || !pedido.trim()) return "Escribe qué hay que hacer.";
  if (pedido.length > 8000) return "El pedido es muy largo: máximo 8.000 caracteres.";
  return null;
}
