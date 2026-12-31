/**
 * Notas, recuerdos y conversaciones leídos de los archivos, que son la verdad.
 * Antes salían de su copia en Supabase: con la base caída el índice se congelaba,
 * y releerla entera cada 15 minutos gastaba la cuota.
 */
import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import matter from "gray-matter";
import { conversationLocalKey, type StoredMessage } from "../conversations.js";
import { esPrivada } from "../frentes/privado.js";
import { HERMES_HOME } from "../home.js";
import { leerRecuerdos, recuerdosPath } from "./recuerdos.js";
import { allCollectors, memoryToSourceDoc, MIN_CHAT_CHARS, type SourceCollector, type SourceDoc } from "./sources.js";

const CARPETAS = ["projects", "00 Inbox", "10 Notas"];
const DE_ARCHIVO = new Set(["memory", "vault", "conversation"]);
/** Lo que aún vive solo en la base se relee poco: cambia poco y cada lectura cuesta cuota. */
export const REFRESCO_BASE_MS = 6 * 60 * 60_000;

async function recorrer(dir: string, ext: string, out: string[] = []): Promise<string[]> {
  let entradas;
  try {
    entradas = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return out;
    throw err;
  }
  for (const e of entradas) {
    if (e.name.startsWith(".")) continue;
    if (e.isDirectory()) await recorrer(join(dir, e.name), ext, out);
    else if (e.name.endsWith(ext)) out.push(join(dir, e.name));
  }
  return out;
}

export async function leerNotas(vault: string): Promise<SourceDoc[]> {
  await stat(vault); // sin vault se lanza el error: así el índice conserva lo que ya tenía
  const out: SourceDoc[] = [];
  for (const carpeta of CARPETAS) {
    for (const abs of await recorrer(join(vault, carpeta), ".md")) {
      const info = await stat(abs);
      if (info.size > 512 * 1024) continue;
      const raw = await readFile(abs, "utf8");
      let data: Record<string, unknown> = {};
      let content = raw;
      try {
        ({ data, content } = matter(raw));
      } catch {
        /* encabezado mal escrito: se indexa el texto tal cual */
      }
      const text = content.trim().slice(0, 16_000);
      if (!text) continue;
      const ref = relative(vault, abs);
      out.push({
        source: "vault",
        ref,
        title: String(data.title ?? data.proyecto ?? ref.split("/").pop()!.replace(/\.md$/, "")),
        text,
        project: ref.match(/^projects\/([^/]+)\//)?.[1] ?? null,
        createdAt: info.mtime.toISOString(),
      });
    }
  }
  return out;
}

type Mensaje = { role: string; content: string; ts: string; project: string; voz?: boolean; key: string };
const aDoc = (m: Mensaje): SourceDoc => ({
  source: "conversation",
  ref: m.key,
  title: `${m.role} · ${m.project}${m.voz ? " (voz)" : ""}`,
  text: m.content,
  project: m.project,
  createdAt: m.ts,
});

/**
 * Las conversaciones activas y archivadas, más la última exportación de la base
 * (ahí está lo viejo que los archivos ya recortaron y lo hablado por voz).
 */
export async function leerCharlas(dataDir: string, exportaciones: string): Promise<SourceDoc[]> {
  const todos = new Map<string, Mensaje>();
  const sumar = (m: Mensaje) => void (typeof m.content === "string" && m.content.trim().length >= MIN_CHAT_CHARS && todos.set(m.key, m));
  for (const copia of (await readdir(exportaciones).catch(() => [])).filter((n) => n.startsWith("supabase-")).sort()) {
    const raw = await readFile(join(exportaciones, copia, "conversation_messages.ndjson"), "utf8").catch(() => "");
    for (const l of raw.split("\n")) {
      if (!l.trim()) continue;
      const r = JSON.parse(l);
      sumar({ key: String(r.local_key ?? r.id), role: r.role, content: r.content, ts: r.ts ?? r.created_at, project: r.project_slug ?? "general", voz: r.channel === "voice" });
    }
  }
  const raiz = join(dataDir, "conversations");
  for (const abs of await recorrer(raiz, ".json")) {
    const partes = relative(raiz, abs).split("/");
    const project = partes[0] === "archive" ? partes[1]! : partes[0]!.replace(/\.json$/, "");
    if (esPrivada(project)) continue;
    const lista = JSON.parse(await readFile(abs, "utf8")) as StoredMessage[];
    if (!Array.isArray(lista)) continue;
    for (const m of lista) sumar({ key: conversationLocalKey(project, m), role: m.role, content: m.content, ts: m.ts, project });
  }
  return [...todos.values()].map(aDoc);
}

export function fileCollectors(d: { home: string; vault: string; dataDir: string }): SourceCollector[] {
  return [
    {
      id: "memory",
      origin: "local",
      collect: async () => (await leerRecuerdos(recuerdosPath(d.home))).map(memoryToSourceDoc),
    },
    ...(d.vault ? [{ id: "vault" as const, origin: "local" as const, collect: () => leerNotas(d.vault) }] : []),
    { id: "conversation", origin: "local", collect: () => leerCharlas(d.dataDir, join(d.home, "backups")) },
  ];
}

const cache = new Map<string, { at: number; docs: SourceDoc[] }>();
function pocasVeces(c: SourceCollector, ahora: () => number): SourceCollector {
  if (c.origin !== "supabase") return c;
  return {
    ...c,
    async collect() {
      const antes = cache.get(c.id);
      if (antes && ahora() - antes.at < REFRESCO_BASE_MS) return antes.docs;
      const docs = await c.collect();
      cache.set(c.id, { at: ahora(), docs });
      return docs;
    },
  };
}

/** Las fuentes de una sincronización: archivos para lo que es archivo y la base solo para el resto. */
export function fuentes(db: SupabaseClient | null, d: { home?: string; vault: string; dataDir: string }, ahora = Date.now): SourceCollector[] {
  const home = d.home ?? HERMES_HOME;
  return [
    ...allCollectors(db, home)
      .filter((c) => !(c.origin === "supabase" && DE_ARCHIVO.has(c.id)))
      .map((c) => pocasVeces(c, ahora)),
    ...fileCollectors({ ...d, home }),
  ];
}
