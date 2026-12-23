/**
 * Repos al día sin tocar la carpeta del dueño.
 *
 * Nunca `git pull`: en una carpeta con cambios sin commitear puede chocar o
 * mezclar trabajo. Se hace `fetch` en su clon (solo mueve `origin/*`) y se lee
 * de una copia propia, un worktree suelto en `origin/<base>`. Git corre en este
 * proceso, sin preguntar credenciales y sin ganchos del repo; el modelo nunca
 * ve una credencial.
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { basename, join } from "node:path";
import type { Frente, RepoState } from "@hermes/shared";
import { childEnv } from "../agent/child-env.js";
import { HERMES_DIR, loadFrentes, readJson, reposOf, writeJson } from "./store.js";

const FETCH_TIMEOUT_MS = 60_000;
/** Al abrir la conversación se actualiza si pasó más de esto. */
export const STALE_MS = 10 * 60_000;

export const copiesDir = (frente: string) => join(HERMES_DIR, "repos", frente);
export const copyOf = (frente: string, ruta: string) => join(copiesDir(frente), basename(ruta));
const stateFile = (frente: string) => join(HERMES_DIR, "repos", `${frente}.json`);

export function git(cwd: string, args: string[], timeout = 20_000, hooks = false): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      [...(hooks ? [] : ["-c", "core.hooksPath=/dev/null"]), "-C", cwd, ...args],
      {
        timeout,
        maxBuffer: 16 * 1024 * 1024,
        env: childEnv({
          GIT_TERMINAL_PROMPT: "0",
          GCM_INTERACTIVE: "never",
          GIT_SSH_COMMAND: "ssh -o BatchMode=yes -o ConnectTimeout=10",
          // `git status` reescribe el índice si puede: aquí solo se mira.
          GIT_OPTIONAL_LOCKS: "0",
          GIT_LFS_SKIP_SMUDGE: "1",
        }),
      },
      (err, stdout, stderr) => {
        if (!err) return resolve(stdout.trimEnd());
        const text = `${stderr || err.message}`.replace(/\/\/[^@\s/]+@/g, "//").trim();
        reject(new Error((err as { killed?: boolean }).killed ? "tardó demasiado" : text.split("\n").slice(-3).join(" ").slice(0, 300)));
      },
    );
  });
}

/** El motivo en palabras: esto se lee en la interfaz. */
export function explainGitError(msg: string): string {
  if (/could not read Username|Authentication failed|Permission denied|terminal prompts disabled|TF401|access rights/i.test(msg)) return "Falta la credencial de este repo en esta máquina";
  if (/resolve host|timed? ?out|tardó demasiado|unable to access|Connection/i.test(msg)) return "Sin red o el servidor no respondió";
  if (/couldn't find remote ref|unknown revision|not a valid|invalid reference/i.test(msg)) return "La rama base configurada no existe en el remoto";
  return msg.slice(0, 160);
}

async function defaultBase(ruta: string): Promise<string> {
  const head = await git(ruta, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]).catch(() => "");
  return head.replace(/^origin\//, "") || "main";
}

/** Trae lo último y deja la copia de lectura al día. Nunca lanza. */
export async function syncRepo(frente: string, repo: { ruta: string; base: string }, prev?: RepoState): Promise<RepoState> {
  const nombre = basename(repo.ruta);
  const state: RepoState = { nuevos: 0, openspec: false, ...prev, nombre, ruta: repo.ruta, base: repo.base, ok: false, error: undefined };
  if (!existsSync(repo.ruta)) return { ...state, error: "La carpeta no existe en esta máquina" };
  try {
    state.base = repo.base || (await defaultBase(repo.ruta));
    await git(repo.ruta, ["fetch", "--prune", "--quiet", "origin"], FETCH_TIMEOUT_MS);
    state.ok = true;
    state.fetchedAt = new Date().toISOString();
  } catch (err) {
    state.error = explainGitError(err instanceof Error ? err.message : String(err));
  }
  try {
    const ref = `refs/remotes/origin/${state.base}`;
    const copy = copyOf(frente, repo.ruta);
    if (!existsSync(copy)) {
      await mkdir(copiesDir(frente), { recursive: true });
      // Registrada pero borrada del disco. Nunca `prune`: olvidaría worktrees del dueño en un disco desconectado.
      await git(repo.ruta, ["worktree", "remove", "--force", copy]).catch(() => undefined);
      await git(repo.ruta, ["worktree", "add", "--detach", copy, ref], FETCH_TIMEOUT_MS);
    } else if (state.ok) {
      await git(copy, ["checkout", "--detach", "--force", "--quiet", ref], FETCH_TIMEOUT_MS);
    }
    const [sha, fecha, ...asunto] = (await git(copy, ["log", "-1", "--format=%h%x09%cI%x09%s"])).split("\t");
    if (prev?.ultimo?.sha && prev.ultimo.sha !== sha) {
      state.nuevos = Number(await git(copy, ["rev-list", "--count", `${prev.ultimo.sha}..HEAD`]).catch(() => "0")) || 0;
    }
    state.ultimo = { sha, fecha, asunto: asunto.join(" ").slice(0, 140) };
    // Hay quien usa OpenSpec en su carpeta sin haberlo subido todavía: cuenta.
    state.openspec = existsSync(join(copy, "openspec")) || existsSync(join(repo.ruta, "openspec"));
    const [rama, atras, status] = await Promise.all([
      git(repo.ruta, ["rev-parse", "--abbrev-ref", "HEAD"]),
      git(repo.ruta, ["rev-list", "--count", `HEAD..${ref}`]),
      git(repo.ruta, ["status", "--porcelain"]),
    ]);
    state.carpeta = { rama, atras: Number(atras) || 0, cambios: status ? status.split("\n").length : 0 };
  } catch (err) {
    state.ok = false;
    state.error ??= explainGitError(err instanceof Error ? err.message : String(err));
  }
  return state;
}

export async function repoStates(frente: string): Promise<RepoState[]> {
  return readJson<RepoState[]>(stateFile(frente), []);
}

const running = new Map<string, Promise<RepoState[]>>();
/** Último intento por frente: un repo que falla no hace repetir todo en cada consulta. */
const intento = new Map<string, number>();
export const isSyncing = (frente: string) => running.has(frente);

/** Actualiza todos los repos de un frente. Dos pedidos a la vez comparten corrida. */
export function syncFrente(f: Frente, opts: { staleMs?: number } = {}): Promise<RepoState[]> {
  const live = running.get(f.id);
  if (live) return live;
  const job = (async () => {
    const prev = await repoStates(f.id);
    const repos = await reposOf(f);
    if (opts.staleMs && prev.length === repos.length && Date.now() - (intento.get(f.id) ?? 0) < opts.staleMs) return prev;
    if (opts.staleMs && prev.length === repos.length && prev.every((r) => r.fetchedAt && Date.now() - Date.parse(r.fetchedAt) < opts.staleMs!)) return prev;
    intento.set(f.id, Date.now());
    const out = await Promise.all(repos.map((r) => syncRepo(f.id, r, prev.find((p) => p.ruta === r.ruta))));
    if (repos.length) await writeJson(stateFile(f.id), out);
    return out;
  })().finally(() => running.delete(f.id));
  running.set(f.id, job);
  return job;
}

/** Trabajo periódico: todos los frentes, uno tras otro para no saturar la máquina. */
export async function syncAllFrentes(): Promise<void> {
  for (const f of loadFrentes()) await syncFrente(f, { staleMs: STALE_MS }).catch((err) => console.error(`[frentes] ${f.id}:`, String(err).slice(0, 160)));
}
