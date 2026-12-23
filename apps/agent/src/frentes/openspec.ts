/** Lectura de `openspec/` en las copias al día, y validación con su CLI. */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { changeTitle, tasksProgress, type CambioAbierto, type RepoState } from "@hermes/shared";
import { childEnv } from "../agent/child-env.js";
import { copyOf, git } from "./repos.js";

export const CHANGE_RE = /^[a-z0-9][a-z0-9._-]{0,80}$/i;
const read = (p: string) => readFile(p, "utf8").catch(() => "");

/** De dónde se lee OpenSpec: la copia al día o, si no está subido, la carpeta del dueño. */
export function openspecRoot(frente: string, r: Pick<RepoState, "ruta">): string {
  const copy = copyOf(frente, r.ruta);
  return existsSync(join(copy, "openspec")) ? copy : r.ruta;
}

/** Los cambios abiertos (no archivados) de un repo. */
export async function openChanges(repo: string, root: string): Promise<CambioAbierto[]> {
  const dir = join(root, "openspec", "changes");
  const names = (await readdir(dir, { withFileTypes: true }).catch(() => []))
    .filter((d) => d.isDirectory() && d.name !== "archive" && CHANGE_RE.test(d.name))
    .map((d) => d.name);
  return Promise.all(
    names.map(async (cambio) => {
      const [proposal, tasks] = await Promise.all([read(join(dir, cambio, "proposal.md")), read(join(dir, cambio, "tasks.md"))]);
      return { repo, cambio, titulo: changeTitle(proposal, cambio), ...tasksProgress(tasks) };
    }),
  );
}

export async function frenteChanges(frente: string, repos: RepoState[]): Promise<CambioAbierto[]> {
  const lists = await Promise.all(repos.filter((r) => r.openspec).map((r) => openChanges(r.nombre, openspecRoot(frente, r))));
  return lists.flat();
}

/** Los documentos de un cambio en una rama, en el orden en que se leen. */
export async function changeDocs(ruta: string, rama: string, cambio: string): Promise<{ nombre: string; md: string }[]> {
  if (!CHANGE_RE.test(cambio)) return [];
  const dir = `openspec/changes/${cambio}`;
  const files = (await git(ruta, ["ls-tree", "-r", "--name-only", `refs/heads/${rama}`, `${dir}/`]).catch(() => "")).split("\n").filter((f) => f.endsWith(".md"));
  const orden = ["proposal.md", "design.md", "tasks.md"];
  const pos = (f: string) => {
    const i = orden.indexOf(f.slice(dir.length + 1));
    return i < 0 ? orden.length : i;
  };
  return Promise.all(
    files
      .sort((a, b) => pos(a) - pos(b) || a.localeCompare(b))
      .slice(0, 20)
      .map(async (f) => ({ nombre: f.slice(dir.length + 1), md: (await git(ruta, ["show", `refs/heads/${rama}:${f}`])).slice(0, 60_000) })),
  );
}

function openspecBin(): string {
  const local = join(homedir(), ".local", "bin", "openspec");
  return process.env.OPENSPEC_BIN || (existsSync(local) ? local : "openspec");
}

/** `openspec validate <cambio> --strict`. ok=false trae los errores como texto. */
export function validateChange(root: string, cambio: string): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    execFile(
      openspecBin(),
      ["validate", cambio, "--strict", "--no-interactive"],
      { cwd: root, timeout: 60_000, env: childEnv({ OPENSPEC_TELEMETRY: "0" }) },
      (err, stdout, stderr) => resolve({ ok: !err, output: `${stdout}\n${stderr}${err && !stdout && !stderr ? err.message : ""}`.trim().slice(0, 4000) }),
    );
  });
}
