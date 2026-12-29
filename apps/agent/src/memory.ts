import { randomUUID } from "node:crypto";
import type { Memory, MemoryType } from "@hermes/shared";
import { supabase, hasSupabase } from "./supabase.js";
import { embed } from "./embeddings.js";
import { env } from "./env.js";
import { guardarRecuerdo, leerRecuerdos, type Recuerdo } from "./memoria/recuerdos.js";
import { indexMemory, searchMemoria, similarMemory } from "./memoria/service.js";

export interface SaveMemoryInput {
  content: string;
  type: MemoryType;
  project?: string;
  tags?: string[];
  importance?: number;
  source?: string;
  summary?: string;
}

/** Umbral de coseno a partir del cual dos memorias se consideran la misma. */
const DEDUP_SIMILARITY = 0.9;

export async function saveMemory(input: SaveMemoryInput): Promise<string> {
  // Dedup con el índice local: si ya hay uno casi igual del mismo tipo, es una versión nueva de ese.
  const local = await similarMemory(input.content, input.type, input.summary).catch(() => null);
  const antes = local && local.similarity >= DEDUP_SIMILARITY ? (await leerRecuerdos()).find((r) => r.id === local.ref) : undefined;
  const ahora = new Date().toISOString();
  const row: Recuerdo = {
    id: antes?.id ?? randomUUID(),
    type: input.type,
    content: input.content,
    summary: input.summary ?? antes?.summary ?? null,
    project_slug: input.project ?? antes?.project_slug ?? null,
    tags: [...new Set([...(antes?.tags ?? []), ...(input.tags ?? [])])],
    importance: Math.max(antes?.importance ?? 0, input.importance ?? 3),
    source: input.source ?? "agent",
    machine: env.MACHINE_NAME,
    created_at: antes?.created_at ?? ahora,
    updated_at: ahora,
  };
  // Primero al archivo, que es la verdad: la base es una copia y puede no estar.
  await guardarRecuerdo(row);
  void indexMemory(row, local?.vector).catch(logIndexError);
  void espejar(row).catch((err) => console.error("[memoria] la copia en Supabase no entró:", (err as Error).message));
  return antes ? `Memoria actualizada (${row.id}): ya existía una casi idéntica.` : `Memoria guardada (${row.id}).`;
}

async function espejar(row: Recuerdo): Promise<void> {
  if (!supabase) return;
  const embedding = await embed(row.content);
  const { error } = await supabase.from("memories").upsert({ ...row, ...(embedding ? { embedding } : {}) });
  if (error) throw new Error(error.message);
}

function logIndexError(err: unknown): void {
  console.error("[memoria] no pude agregar la memoria al índice local:", (err as Error)?.message ?? err);
}

export async function searchMemory(
  query: string,
  type?: MemoryType,
  limit = 8,
): Promise<Memory[]> {
  const todos = (await leerRecuerdos()).filter((r) => !type || r.type === type);
  const porId = new Map(todos.map((r) => [r.id, r]));
  const { hits } = await searchMemoria(query, { sources: ["memory"], limit: type ? limit * 3 : limit }).catch(() => ({ hits: [] }));
  const encontrados = [...new Set(hits.map((h) => h.ref))].flatMap((ref) => porId.get(ref) ?? []);
  const q = query.toLowerCase();
  // Sin índice todavía: texto tal cual, lo más reciente primero.
  return (encontrados.length ? encontrados : todos.filter((r) => r.content.toLowerCase().includes(q))).slice(0, limit) as Memory[];
}

export async function recentMemories(limit = 10): Promise<Memory[]> {
  return (await leerRecuerdos()).slice(0, limit) as Memory[];
}

export async function savePreference(key: string, value: unknown): Promise<string> {
  if (!supabase) return "Supabase no configurado: la preferencia no se guardó.";
  const { error } = await supabase.from("preferences").upsert({
    key,
    value,
    updated_at: new Date().toISOString(),
  });
  return error ? `Error: ${error.message}` : `Preferencia "${key}" guardada.`;
}

export async function listPreferences(): Promise<Record<string, unknown>> {
  if (!supabase) return {};
  const { data } = await supabase.from("preferences").select("key,value").limit(50);
  return Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
}

export async function memoriesCount(): Promise<number> {
  return (await leerRecuerdos()).length;
}

export { hasSupabase };
