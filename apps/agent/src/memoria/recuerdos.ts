/**
 * Los recuerdos en un archivo propio: la verdad ya no es la base de datos.
 * Solo se agrega (una línea por versión, gana la última de cada id), así que
 * actualizar un recuerdo no borra lo que decía antes.
 */
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { HERMES_HOME } from "../home.js";

export interface Recuerdo {
  id: string;
  type: string;
  content: string;
  summary: string | null;
  project_slug: string | null;
  tags: string[];
  importance: number;
  source: string;
  machine: string;
  created_at: string;
  updated_at?: string;
}

export const recuerdosPath = (home = HERMES_HOME) => join(home, "memoria", "recuerdos.jsonl");

export async function leerRecuerdos(path = recuerdosPath()): Promise<Recuerdo[]> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const porId = new Map<string, Recuerdo>();
  for (const l of raw.split("\n")) {
    if (!l.trim()) continue;
    try {
      const r = JSON.parse(l) as Recuerdo;
      if (r.id && r.content) porId.set(r.id, r);
    } catch {
      /* línea a medias de un corte */
    }
  }
  return [...porId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function guardarRecuerdo(r: Recuerdo, path = recuerdosPath()): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  // El salto va también adelante: una línea cortada no se traga a la siguiente.
  await appendFile(path, `\n${JSON.stringify(r)}\n`, { encoding: "utf8", flush: true });
}
