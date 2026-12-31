/**
 * Agentes privados (`privado: true` en frentes.json): lo que se habla con ellos
 * se queda en esta máquina. No se copia a Supabase ni a la nube, no entra al
 * índice de memoria ni al aprendizaje, y sus archivos viven en su propia carpeta.
 *
 * Va aparte de `store` a propósito: conversations.ts lo necesita y store ya
 * depende, por las juntas, de medio agente.
 */
import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { normalizeFrentes } from "@hermes/shared";

const dir = () => process.env.HERMES_FRENTES_DIR || join(homedir(), ".hermes-os");

export const PRIVADO_DIR = join(dir(), "privado");
export const carpetaPrivada = (id: string) => join(PRIVADO_DIR, id);

let cache: { mtime: number; claves: Set<string> } = { mtime: -1, claves: new Set() };

/** `clave` = «frente:salud» o su nombre de archivo, «frente_salud». */
export function esPrivada(clave: string): boolean {
  const archivo = join(dir(), "frentes.json");
  try {
    const mtime = statSync(archivo).mtimeMs;
    if (mtime !== cache.mtime) {
      const claves = normalizeFrentes(JSON.parse(readFileSync(archivo, "utf8"))).filter((f) => f.privado).map((f) => `frente_${f.id}`);
      cache = { mtime, claves: new Set(claves) };
    }
  } catch {
    // Archivo a medio escribir: vale lo último que se supo.
  }
  return cache.claves.has(clave.toLowerCase().replace(":", "_"));
}
