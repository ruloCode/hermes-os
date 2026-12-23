/**
 * «Estado Actual» de la nota del proyecto después de una junta. Se AGREGA una
 * entrada con fecha (lo que ya decía es del dueño) y se puede deshacer: quitar
 * exactamente lo agregado, sin pisar lo que se haya escrito después.
 */
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { env } from "../env.js";
import { readProjects } from "../vault/projects.js";
import { HERMES_DIR, readJson, writeJson } from "./store.js";

const FILE = join(HERMES_DIR, "frentes-notas.json");
type Undo = Record<string, { path: string; entry: string; ts: string }>;

export function insertarEstado(raw: string, entry: string): string {
  const lines = raw.split("\n");
  const idx = lines.findIndex((l) => /^#{1,3}\s*.*Estado Actual/i.test(l));
  if (idx === -1) return `${raw}\n## Estado Actual\n${entry}`;
  lines.splice(idx + 1, 0, entry);
  return lines.join("\n");
}

/** Quita la entrada si sigue tal cual; null = ya la cambiaron. */
export function quitarEstado(raw: string, entry: string): string | null {
  const at = raw.indexOf(`${entry}\n`);
  return at < 0 ? null : raw.slice(0, at) + raw.slice(at + entry.length + 1);
}

export async function anotarEstado(project: string, junta: string, texto: string): Promise<string | null> {
  const p = (await readProjects(true)).find((x) => x.slug.toLowerCase() === project.toLowerCase());
  const clean = texto.trim().slice(0, 1200);
  if (!p || !clean) return null;
  const path = join(env.VAULT_PATH, "projects", p.slug, `${p.name}.md`);
  const raw = await readFile(path, "utf8").catch(() => null);
  if (raw === null) return null;
  const entry = `\n> [!note] Hermes, ${new Date().toLocaleDateString("sv-SE")}, junta «${junta}»\n> ${clean.replace(/\n/g, "\n> ")}\n`;
  await writeFile(path, insertarEstado(raw, entry), "utf8");
  const id = randomUUID().slice(0, 8);
  const all = Object.entries(await readJson<Undo>(FILE, {})).slice(-60);
  await writeJson(FILE, Object.fromEntries([...all, [id, { path, entry, ts: new Date().toISOString() }]]));
  return id;
}

export async function deshacerEstado(id: string): Promise<{ ok: boolean; error?: string }> {
  const all = await readJson<Undo>(FILE, {});
  const u = all[id];
  if (!u) return { ok: false, error: "Ese cambio ya se deshizo." };
  const next = quitarEstado(await readFile(u.path, "utf8").catch(() => ""), u.entry);
  if (next === null) return { ok: false, error: "Esa parte de la nota ya cambió. No la toqué." };
  await writeFile(u.path, next, "utf8");
  delete all[id];
  await writeJson(FILE, all);
  return { ok: true };
}
