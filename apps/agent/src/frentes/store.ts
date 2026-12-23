/**
 * Frentes del dueño (~/.hermes-os/frentes.json) y su vocabulario de dictado.
 * La configuración es dato personal: nunca vive en el repo.
 */
import { statSync, readFileSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import {
  frenteOfProject,
  normalizeFrentes,
  ownerNamesIn,
  type Correccion,
  type Frente,
  type OwnerNames,
  type VocabTerm,
} from "@hermes/shared";
import { env } from "../env.js";
import { OWNER } from "../owner.js";
import { readProjects, resolveProjectRepos } from "../vault/projects.js";
import { getMeeting, listMeetings } from "../meetings/store.js";

export const HERMES_DIR = process.env.HERMES_FRENTES_DIR || join(homedir(), ".hermes-os");
const FILE = join(HERMES_DIR, "frentes.json");

export async function readJson<T>(path: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as T;
  } catch {
    return fallback;
  }
}

/** Escritura atómica: un corte a la mitad no deja el archivo roto. */
export async function writeJson(path: string, data: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  await rename(tmp, path);
}

let cache: { mtime: number; list: Frente[] } | null = null;

/** Los frentes configurados (con el general al final). Se relee al cambiar el archivo. */
export function loadFrentes(): Frente[] {
  let mtime = 0;
  try {
    mtime = statSync(FILE).mtimeMs;
    if (cache?.mtime === mtime) return cache.list;
    cache = { mtime, list: normalizeFrentes(JSON.parse(readFileSync(FILE, "utf8"))) };
    return cache.list;
  } catch (err) {
    if (mtime) {
      console.error("[frentes] frentes.json no se pudo leer:", String(err).slice(0, 160));
      if (cache) return cache.list;
    }
    return normalizeFrentes([]);
  }
}

export function getFrente(id: string | undefined | null): Frente | undefined {
  return id ? loadFrentes().find((f) => f.id === id.toLowerCase()) : undefined;
}

/** Cómo se reconoce al dueño en las juntas de un proyecto. */
export function ownerNamesFor(project: string | undefined | null): string[] {
  return ownerNamesIn(frenteOfProject(loadFrentes(), project), OWNER, env.OWNER_ALIASES);
}

export function ownerFor(project: string | undefined | null): OwnerNames {
  const names = ownerNamesFor(project);
  // El nombre propio puede estar en `noSoyYo` de un frente: entonces no se usa.
  return names[0] === OWNER ? { name: OWNER, aliases: names.slice(1) } : { aliases: names };
}

/** Repos del frente en esta máquina: los declarados y, si no hay, los de sus notas. */
export async function reposOf(f: Frente): Promise<{ ruta: string; base: string }[]> {
  if (f.repos.length) return f.repos;
  const projects = await readProjects();
  const out: { ruta: string; base: string }[] = [];
  for (const slug of f.proyectos) {
    const p = projects.find((x) => x.slug.toLowerCase() === slug.toLowerCase());
    if (!p) continue;
    for (const r of resolveProjectRepos(p)) if (!out.some((x) => x.ruta === r.root)) out.push({ ruta: r.root, base: "" });
  }
  return out;
}

// ── Vocabulario ─────────────────────────────────────────────────────────

interface VocabFile {
  terminos: string[];
  devueltas: Correccion[];
}
const vocabFile = (id: string) => join(HERMES_DIR, "frentes-vocabulario", `${id}.json`);

/** Nombre utilizable de una persona del acta: sin apellidos ni etiquetas. */
const firstName = (s: string) => s.trim().split(/\s+/)[0] ?? "";

/**
 * Lo que el dictado de un frente debe escribir bien: el frente, sus proyectos y
 * repos, las personas de sus últimas actas y lo que el dueño agregó a mano.
 */
export async function vocabularyOf(f: Frente): Promise<{ terms: VocabTerm[]; devueltas: Correccion[] }> {
  const saved = await readJson<Partial<VocabFile>>(vocabFile(f.id), {});
  const projects = await readProjects();
  const terms = new Map<string, VocabTerm>();
  const add = (term: string, persona = false) => {
    const t = term.trim();
    if (t.length >= 4 && !terms.has(t.toLowerCase())) terms.set(t.toLowerCase(), { term: t, ...(persona ? { persona } : {}) });
  };
  for (const t of saved.terminos ?? []) add(t);
  add(f.nombre);
  for (const slug of f.proyectos) add(projects.find((p) => p.slug === slug)?.name ?? slug);
  for (const a of f.alias) add(a, true);
  for (const slug of f.proyectos.slice(0, 4)) {
    const recent = (await listMeetings(slug).catch(() => [])).slice(0, 5);
    for (const m of await Promise.all(recent.map((r) => getMeeting(slug, r.id).catch(() => null)))) {
      for (const who of [...(m?.outcomes?.people ?? []), ...(m?.outcomes?.commitments ?? []).map((c) => c.who)]) {
        const name = firstName(who);
        if (/^\p{Lu}\p{Ll}+$/u.test(name) && !/^hablante$/i.test(name)) add(name, true);
      }
    }
  }
  return { terms: [...terms.values()].slice(0, 120), devueltas: saved.devueltas ?? [] };
}

export async function editVocabulary(
  id: string,
  change: { agregar?: string; quitar?: string; devolver?: Correccion },
): Promise<void> {
  const cur = await readJson<Partial<VocabFile>>(vocabFile(id), {});
  let terminos = cur.terminos ?? [];
  const devueltas = cur.devueltas ?? [];
  if (change.agregar) terminos = [...new Set([...terminos, change.agregar.trim().slice(0, 60)])].filter(Boolean);
  if (change.quitar) terminos = terminos.filter((t) => t !== change.quitar);
  if (change.devolver) devueltas.push(change.devolver);
  await writeJson(vocabFile(id), { terminos, devueltas: devueltas.slice(-200) });
}
