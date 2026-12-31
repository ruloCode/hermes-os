/**
 * Frentes: un agente por cada frente de trabajo del dueño (un cliente, sus
 * proyectos personales…), con una sola conversación. Qué frentes existen es
 * DATO (`~/.hermes-os/frentes.json`), nunca código: aquí solo viven el esquema
 * y las reglas puras (a qué frente pertenece un proyecto, con qué nombres se
 * reconoce al dueño, vocabulario del dictado, avance de una spec).
 *
 * Tests en `apps/agent/src/frentes/frentes.test.ts`.
 */
import type { PasoProceso } from "./turno.js";
import { textKey } from "./meeting-outcomes.js";

export const FRENTE_AVATARS = ["rombo", "hexagono", "circulo", "pico", "flor", "cuadro"] as const;
export type FrenteAvatar = (typeof FRENTE_AVATARS)[number];

export interface FrenteRepo {
  /** Carpeta del dueño en esta máquina. Hermes nunca la cambia. */
  ruta: string;
  /** Rama de la que se lee lo último (no siempre es main). */
  base: string;
}

/** Un servidor que el agente opera por SSH con acciones fijas (la lista la impone el servidor). */
export interface FrenteServidor {
  nombre: string;
  host: string;
  usuario: string;
  /** Ruta de la llave privada PROPIA del agente. */
  llave: string;
  /** Uso de cada acción: «reiniciar <servicio>». La primera palabra es el verbo. */
  acciones: string[];
  /** Verbos que cambian algo; los demás solo consultan. */
  cambios?: string[];
  /** Lo que el agente debe saber al usarlo (quién aprueba qué). */
  notas?: string;
}

export interface Frente {
  id: string;
  nombre: string;
  avatar: FrenteAvatar;
  /** Slugs del vault. El primero es el principal. */
  proyectos: string[];
  /** Cómo le dicen al dueño en ESTE frente. */
  alias: string[];
  /** Alias globales que aquí son otra persona. */
  noSoyYo: string[];
  repos: FrenteRepo[];
  servidor?: FrenteServidor;
  /** Cómo debe comportarse este agente, en palabras del dueño (un tutor, un entrenador…). */
  instrucciones?: string;
  /** Lo que se habla aquí no sale de esta máquina (frentes/privado.ts). */
  privado?: boolean;
  /** Pide la huella (teléfono) o la clave (web) para abrirlo. Siempre es privado (frentes/candado.ts). */
  candado?: boolean;
  /** Lleva la plata del dueño: ve el libro y puede cambiarlo (finance/agente.ts). */
  finanzas?: boolean;
  /** Lleva una lista de pendientes a la vista (frentes/pendientes.ts). */
  pendientes?: boolean;
  /** Convertir cada junta en specs sin que lo pidan. */
  alTerminarJunta: boolean;
}

/** El frente general: recibe todo lo que no pertenece a otro. */
export const FRENTE_GENERAL = "hermes";

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === "string").map((s) => s.trim()).filter(Boolean))] : [];

function normalizeServidor(raw: unknown): FrenteServidor | undefined {
  const o = rec(raw);
  const [nombre, host, usuario, llave, notas] = [o.nombre, o.host, o.usuario, o.llave, o.notas].map((v) => (typeof v === "string" ? v.trim() : ""));
  const acciones = strings(o.acciones);
  const cambios = strings(o.cambios);
  if (!/^[a-z0-9][a-z0-9.-]*$/i.test(host) || !/^[a-z_][a-z0-9_-]*$/.test(usuario) || !llave || !acciones.length) return undefined;
  return { nombre: nombre || host, host, usuario, llave, acciones, ...(cambios.length ? { cambios } : {}), ...(notas ? { notas } : {}) };
}

/**
 * Lee la configuración tal como la escribió una persona: descarta lo inválido,
 * deja cada proyecto en UN solo frente (gana el primero) y siempre agrega el
 * frente general al final.
 */
export function normalizeFrentes(raw: unknown): Frente[] {
  const list = Array.isArray(raw) ? raw : Array.isArray(rec(raw).frentes) ? (rec(raw).frentes as unknown[]) : [];
  const out: Frente[] = [];
  const ids = new Set<string>();
  const taken = new Set<string>();
  for (const item of list) {
    const o = rec(item);
    const id = String(o.id ?? "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
    if (!id || ids.has(id)) continue;
    ids.add(id);
    const proyectos = strings(o.proyectos).filter((slug) => {
      const key = slug.toLowerCase();
      if (taken.has(key)) return false;
      taken.add(key);
      return true;
    });
    const servidor = normalizeServidor(o.servidor);
    const instrucciones = typeof o.instrucciones === "string" ? o.instrucciones.trim().slice(0, 4000) : "";
    out.push({
      id,
      nombre: String(o.nombre ?? id).trim() || id,
      avatar: FRENTE_AVATARS.includes(o.avatar as FrenteAvatar) ? (o.avatar as FrenteAvatar) : FRENTE_AVATARS[out.length % FRENTE_AVATARS.length],
      proyectos,
      alias: strings(o.alias),
      noSoyYo: strings(o.noSoyYo),
      repos: (Array.isArray(o.repos) ? o.repos : [])
        .map((r) => ({ ruta: String(rec(r).ruta ?? "").trim(), base: String(rec(r).base ?? "").trim() || "main" }))
        .filter((r) => r.ruta && /^[\w./-]+$/.test(r.base) && !r.base.startsWith("-")),
      ...(servidor ? { servidor } : {}),
      ...(instrucciones ? { instrucciones } : {}),
      ...(o.privado === true || o.candado === true ? { privado: true } : {}),
      ...(o.candado === true ? { candado: true } : {}),
      ...(o.finanzas === true ? { finanzas: true } : {}),
      ...(o.pendientes === true ? { pendientes: true } : {}),
      alTerminarJunta: o.alTerminarJunta === true,
    });
  }
  if (!ids.has(FRENTE_GENERAL)) {
    out.push({ id: FRENTE_GENERAL, nombre: "Hermes", avatar: "cuadro", proyectos: [], alias: [], noSoyYo: [], repos: [], alTerminarJunta: false });
  }
  return out;
}

/** El frente de un proyecto; los que no están en ninguno van al general. */
export function frenteOfProject(frentes: Frente[], slug: string | null | undefined): Frente {
  const key = (slug ?? "").toLowerCase();
  const general = frentes.find((f) => f.id === FRENTE_GENERAL) ?? frentes[frentes.length - 1];
  return (key && frentes.find((f) => f.proyectos.some((p) => p.toLowerCase() === key))) || general;
}

/**
 * Los nombres con que se reconoce al dueño en un frente: su nombre, los alias
 * globales y los del frente, menos los que ahí son otra persona.
 */
export function ownerNamesIn(frente: Frente | undefined, owner: string, globalAliases: string[]): string[] {
  const not = new Set((frente?.noSoyYo ?? []).map(textKey));
  const seen = new Set<string>();
  return [owner, ...(frente?.alias ?? []), ...globalAliases].filter((n) => {
    const k = textKey(n);
    if (k.length < 2 || not.has(k) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ── Conversación ────────────────────────────────────────────────────────

/** Tarjeta de un mensaje. `content` siempre lleva el mismo hecho en texto. */
export type FrenteCard =
  | {
      kind: "junta";
      project: string;
      meetingId: string;
      title: string;
      fecha: string;
      duracionMin?: number | null;
      /** Compromisos del dueño, tal como quedaron en el acta. */
      mios: { what: string; when?: string }[];
      decisiones: number;
      deOtros: number;
    }
  | {
      kind: "specs";
      ids: string[];
      meetingId?: string;
      /** La nota del proyecto se actualizó: con esto se deshace. */
      undoId?: string;
    };

/** Archivo que acompaña un mensaje. Los bytes los sirve `/frentes/:id/adjuntos/:aid`. */
export interface Adjunto {
  id: string;
  nombre: string;
  /** «video» solo lo muestra el agente: el modelo no puede leerlo. */
  tipo: "imagen" | "documento" | "video";
  mime: string;
  bytes: number;
  /** En píxeles, solo imágenes: guardan su lugar antes de cargar. */
  ancho?: number;
  alto?: number;
}

export interface FrenteMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  ts: string;
  card?: FrenteCard;
  adjuntos?: Adjunto[];
  /** Cómo llegó a la respuesta (solo las recientes). */
  proceso?: PasoProceso[];
  segundos?: number;
  /** El dueño la cortó. */
  detenido?: boolean;
}

// ── Repos ───────────────────────────────────────────────────────────────

export interface RepoState {
  nombre: string;
  ruta: string;
  base: string;
  /** La última actualización salió bien. */
  ok: boolean;
  error?: string;
  /** Cuándo se trajo lo último con éxito (ISO). */
  fetchedAt?: string;
  /** Commits que llegaron en la última actualización con novedades. */
  nuevos: number;
  ultimo?: { sha: string; asunto: string; fecha: string };
  /** La carpeta de trabajo del dueño: solo se mira. */
  carpeta?: { rama: string; atras: number; cambios: number };
  /** Tiene carpeta `openspec/`. */
  openspec: boolean;
}

// ── Specs ───────────────────────────────────────────────────────────────

export type SpecEstado = "borrador" | "pendiente" | "aprobada" | "implementando" | "implementada" | "fallo" | "descartada";

/** Una spec que Hermes escribió a partir de una junta. */
export interface FrenteSpec {
  id: string;
  frente: string;
  repo: string;
  /** Carpeta del cambio en `openspec/changes/`. */
  cambio: string;
  rama: string;
  titulo: string;
  tipo: "nueva" | "amplia";
  /** Qué cambia, en una o dos frases. */
  resumen: string;
  /** Cuándo queda bien, en lenguaje corriente. */
  criterios: string[];
  /** Lo que falta saber para poder implementarla. */
  falta?: string;
  /** De dónde salió: el punto del acta. */
  origen: { meetingId: string; project: string; junta: string; fecha: string; cita: string };
  estado: SpecEstado;
  /** Por qué no valida (solo `borrador`) o por qué falló la corrida. */
  error?: string;
  creada: string;
  resuelta?: string;
  /** Corrida de implementación. */
  runId?: string;
  ramaTrabajo?: string;
  /** Cuándo el dueño subió la rama de trabajo. */
  subida?: string;
}

/** Un cambio abierto de OpenSpec en la rama base (lo haya escrito quien sea). */
export interface CambioAbierto {
  repo: string;
  cambio: string;
  titulo: string;
  hechas: number;
  total: number;
}

export interface FrenteResumen {
  id: string;
  nombre: string;
  avatar: FrenteAvatar;
  proyectos: { slug: string; name: string }[];
  ultimo: { texto: string; ts: string } | null;
  porRevisar: number;
  repos: { total: number; alDia: number; fallan: number; fetchedAt: string | null; actualizando: boolean };
  /** Hay una junta convirtiéndose en specs ahora. */
  escribiendo: string | null;
  /** Solo si lleva pendientes. */
  pendientes?: { abiertos: number; aprietan: number; sigue: string | null };
  /** Solo si tiene candado. Cerrado, ni lo último ni lo que sigue viajan. */
  candado?: "abierto" | "cerrado";
}

export interface FrenteFicha extends Frente {
  nombresDueno: string[];
  estadoRepos: RepoState[];
  cambios: CambioAbierto[];
  vocabulario: string[];
}

/** Avance de un `tasks.md`: casillas marcadas y totales. */
export function tasksProgress(md: string): { hechas: number; total: number } {
  const boxes = md.match(/^\s*[-*]\s*\[[ xX]\]/gm) ?? [];
  return { total: boxes.length, hechas: boxes.filter((b) => /\[[xX]\]/.test(b)).length };
}

/** Título de un cambio: el primer encabezado útil, o su carpeta en palabras. */
export function changeTitle(proposal: string, folder: string): string {
  const h1 = /^#\s+(.+)$/m.exec(proposal)?.[1]?.replace(/^(propuesta|proposal|change|cambio)\s*[:·-]\s*/i, "").trim();
  if (h1 && !/^(propuesta|proposal|change|cambio|por qué|why)$/i.test(h1)) return h1.slice(0, 120);
  const words = folder.replace(/^\d{4}-\d{2}-\d{2}-/, "").replace(/-/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// ── Vocabulario del dictado ─────────────────────────────────────────────

export interface VocabTerm {
  term: string;
  /** Nombre de persona: solo se corrige si SUENA igual (María no es Mario). */
  persona?: boolean;
}

export interface Correccion {
  /** Lo que se había reconocido. */
  de: string;
  /** El término del vocabulario que quedó. */
  a: string;
}

/** Cómo suena en español de América: c/k/qu, s/z, b/v, ll/y, h muda. */
export function soundKey(s: string): string {
  return textKey(s)
    .replace(/\s+/g, "")
    .replace(/qu(?=[ei])/g, "k")
    .replace(/ck/g, "k")
    .replace(/ch/g, "x")
    .replace(/c(?=[ei])/g, "s")
    .replace(/c/g, "k")
    .replace(/z/g, "s")
    .replace(/v/g, "b")
    .replace(/ll/g, "y")
    .replace(/ph/g, "f")
    .replace(/h/g, "")
    .replace(/(.)\1+/g, "$1");
}

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

/**
 * Corrige términos mal oídos con el vocabulario del frente. Conservador: solo
 * términos de 4 letras o más, casi iguales al oído, y nunca una sustitución que
 * el dueño ya devolvió. Lo que ya está bien escrito no cuenta como corrección.
 */
export function applyVocabulary(
  text: string,
  vocab: VocabTerm[],
  rejected: Correccion[] = [],
): { text: string; corrections: Correccion[] } {
  const no = new Set(rejected.map((r) => `${textKey(r.de)}|${textKey(r.a)}`));
  const exact = new Set(vocab.map((v) => textKey(v.term)));
  const corrections: Correccion[] = [];
  let out = text;
  for (const v of [...vocab].sort((a, b) => b.term.length - a.term.length)) {
    const key = soundKey(v.term);
    if (textKey(v.term).replace(/\s/g, "").length < 4 || key.length < 3) continue;
    const size = v.term.trim().split(/\s+/).length;
    const re = new RegExp(`(?<![\\p{L}\\p{N}])[\\p{L}\\p{N}]+(?:\\s+[\\p{L}\\p{N}]+){${size - 1}}(?![\\p{L}\\p{N}])`, "gu");
    const hits: { at: number; len: number; de: string }[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(out))) {
      const de = m[0];
      // Ventana corrida de palabras: un término de dos puede empezar en cualquiera.
      re.lastIndex = m.index + (/^\S+/.exec(de)?.[0].length ?? 1);
      if (textKey(de) === textKey(v.term) || exact.has(textKey(de))) continue;
      const heard = soundKey(de);
      const allowed = v.persona ? 0 : key.length >= 8 ? 2 : key.length >= 5 ? 1 : 0;
      if (heard[0] !== key[0] || distance(heard, key) > allowed) continue;
      if (no.has(`${textKey(de)}|${textKey(v.term)}`)) continue;
      hits.push({ at: m.index, len: de.length, de });
      re.lastIndex = m.index + de.length;
    }
    for (const h of hits.reverse()) {
      out = out.slice(0, h.at) + v.term + out.slice(h.at + h.len);
      if (!corrections.some((c) => c.de === h.de && c.a === v.term)) corrections.push({ de: h.de, a: v.term });
    }
  }
  return { text: out, corrections: corrections.reverse() };
}

/**
 * ¿El texto ordenado es una limpieza y no una reescritura? Una limpieza quita
 * palabras; si aparecen muchas que nadie dijo, se usa el literal.
 */
export function isFaithfulCleanup(raw: string, clean: string): boolean {
  const words = (s: string) => textKey(s).split(" ").filter((w) => w.length > 3);
  const said = new Set(words(raw));
  const out = words(clean);
  if (!out.length) return words(raw).length === 0;
  if (words(raw).length >= 8 && out.length < words(raw).length * 0.45) return false;
  const added = out.filter((w) => !said.has(w)).length;
  return added <= Math.max(1, Math.floor(out.length * 0.08));
}
