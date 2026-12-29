/**
 * Historial de las notas: cada cambio queda como una versión. El repositorio
 * vive fuera del vault, así Obsidian no ve ni una carpeta de más.
 */
import { execFile } from "node:child_process";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { HERMES_HOME } from "../home.js";

const correr = promisify(execFile);
const IGNORAR = [".DS_Store", ".trash/", ".obsidian/workspace*", ".playwright-mcp/", "*.tmp"];

export const historialDir = (home = HERMES_HOME) => join(home, "notas-historial.git");

const git = (dir: string, vault: string, ...args: string[]) =>
  correr("git", ["--git-dir", dir, "--work-tree", vault, "-c", "user.name=Hermes", "-c", "user.email=hermes@localhost", "-c", "commit.gpgsign=false", "-c", "core.quotepath=false", ...args], {
    maxBuffer: 32 * 1024 * 1024,
  });

/** Guarda una versión si algo cambió. Devuelve cuántos archivos entraron. */
export async function versionar(vault: string, dir = historialDir()): Promise<number> {
  await stat(vault);
  if (!(await stat(join(dir, "HEAD")).catch(() => null))) {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await correr("git", ["init", "--quiet", "--bare", dir]);
    await git(dir, vault, "config", "core.bare", "false");
  }
  await mkdir(join(dir, "info"), { recursive: true });
  await writeFile(join(dir, "info", "exclude"), IGNORAR.join("\n") + "\n");
  await git(dir, vault, "add", "-A");
  const n = (await git(dir, vault, "diff", "--cached", "--name-only")).stdout.split("\n").filter(Boolean).length;
  if (n) await git(dir, vault, "commit", "--quiet", "--no-verify", "-m", `notas: ${n} ${n === 1 ? "cambio" : "cambios"}`);
  return n;
}

export async function ultimaVersion(vault: string, dir = historialDir()): Promise<string | null> {
  try {
    return (await git(dir, vault, "log", "-1", "--format=%cI")).stdout.trim() || null;
  } catch {
    return null;
  }
}
