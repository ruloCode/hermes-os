/**
 * Lo que el dueño decide sobre una spec: aprobarla, implementarla, pedir un
 * cambio o descartarla. Implementar corre en una rama propia (`feat/<cambio>`)
 * y en su propia carpeta; subirla sigue siendo decisión del dueño.
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { puntosDelActa, tasksProgress, type Frente, type FrenteSpec } from "@hermes/shared";
import { getClaudeRun, startClaudeRun } from "../agent/claude-cli.js";
import { getMeeting } from "../meetings/store.js";
import { OWNER } from "../owner.js";
import { postToFrente } from "./conversation.js";
import { enRama, escribirCambio, guardar, ramaExiste } from "./escribir.js";
import { juntaTexto } from "./junta-specs.js";
import { copiesDir, git, repoStates } from "./repos.js";
import { getSpec, listSpecs, patchSpec } from "./specs.js";
import { loadFrentes, ownerFor } from "./store.js";

type R = { ok: true; spec: FrenteSpec } | { ok: false; error: string };
const ocupadas = new Set<string>();

async function con(f: Frente, id: string, fn: (s: FrenteSpec, ruta: string, base: string) => Promise<R>): Promise<R> {
  const key = `${f.id}/${id}`;
  if (ocupadas.has(key)) return { ok: false, error: "Ya se está trabajando en esa spec." };
  ocupadas.add(key);
  try {
    const s = await getSpec(f.id, id);
    const repo = s && (await repoStates(f.id)).find((r) => r.nombre === s.repo);
    if (!s || !repo) return { ok: false, error: "Esa spec ya no está." };
    return await fn(s, repo.ruta, repo.base);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message.slice(0, 300) : String(err) };
  } finally {
    ocupadas.delete(key);
  }
}

const patch = async (s: FrenteSpec, p: Partial<FrenteSpec>): Promise<R> => ({ ok: true, spec: (await patchSpec(s.frente, s.id, p))! });

export function aprobar(f: Frente, id: string, implementar: boolean): Promise<R> {
  return con(f, id, async (s, ruta, base) => {
    let cur = s;
    if (s.estado === "borrador") return { ok: false, error: "Todavía no valida. Pide un cambio primero." };
    if (s.estado === "pendiente") {
      const hoy = new Date().toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });
      await enRama(f.id, ruta, s.rama, base, async (dir) => {
        const p = join(dir, "openspec", "changes", s.cambio, "proposal.md");
        await writeFile(p, `${(await readFile(p, "utf8")).trimEnd()}\n\n> Aprobada por ${OWNER || "el dueño"} el ${hoy}.\n`, "utf8");
        await guardar(dir, s.cambio, `docs(openspec): aprobada, ${s.titulo}`);
      });
      const r = await patch(s, { estado: "aprobada", resuelta: new Date().toISOString() });
      if (!r.ok) return r;
      cur = r.spec;
    } else if (s.estado !== "aprobada" && s.estado !== "fallo") {
      return { ok: false, error: "Esa spec ya no está por aprobar." };
    }
    return implementar ? lanzar(f, cur, ruta) : { ok: true, spec: cur };
  });
}

/**
 * Lo que una implementación corre sin preguntar: probar y hacer commit en su
 * propia carpeta. Lo demás pide permiso en la Oficina (y sin nadie, se niega).
 */
const PERMITIDO = [
  ...["add", "commit", "status", "diff", "log", "show", "mv", "rm"].map((c) => `git ${c}`),
  ...["npm", "pnpm", "yarn"].flatMap((m) => ["install", "test", "run test", "run typecheck", "run lint", "run build"].map((c) => `${m} ${c}`)),
  "npm ci", "pnpm typecheck", "pnpm lint", "pnpm build", "npx tsc", "npx vitest", "node --test",
  "pytest", "python -m pytest", "python3 -m pytest", "python3 -m unittest", "openspec validate",
].map((c) => `Bash(${c}:*)`);
const NEGADO = ["git push", "gh", "vercel", "ssh", "scp", "docker", "supabase", "npm publish", "pnpm publish"].map((c) => `Bash(${c}:*)`);

async function lanzar(f: Frente, s: FrenteSpec, ruta: string): Promise<R> {
  const rama = `feat/${s.cambio}`;
  const dir = join(copiesDir(f.id), ".trabajo", `${s.repo}--${s.cambio}`);
  if (!existsSync(dir)) {
    // Una rama con ese nombre que no abrimos nosotros es trabajo de alguien: no se usa.
    if (s.ramaTrabajo !== rama && (await ramaExiste(ruta, rama))) return { ok: false, error: `Ya hay una rama ${rama} en ese repo. Revísala antes de implementar.` };
    await mkdir(join(copiesDir(f.id), ".trabajo"), { recursive: true });
    await git(ruta, (await ramaExiste(ruta, rama)) ? ["worktree", "add", dir, rama] : ["worktree", "add", "--no-track", "-b", rama, dir, s.rama], 60_000);
  }
  const run = startClaudeRun({
    prompt: [
      `Implementa el cambio de OpenSpec aprobado en openspec/changes/${s.cambio}/.`,
      "Lee CLAUDE.md, proposal.md, design.md si existe, las specs y tasks.md. Haz las tareas en orden y marca cada una en tasks.md cuando esté hecha y comprobada.",
      `Trabaja solo en esta carpeta, en la rama ${rama}. Haz commits pequeños. NO hagas push, no abras PR, no despliegues y no toques bases de datos ni producción.`,
      "Es una carpeta nueva: si hacen falta dependencias para probar, instálalas. Al final corre las pruebas y el typecheck del repo, y di en pocas líneas y sin jerga qué quedó hecho, qué no y con qué lo comprobaste.",
      "Corre los comandos uno por uno, sin `cd` ni tuberías. Si uno se niega, no lo rodees: sigue con lo demás y dilo al final.",
    ].join("\n"),
    cwd: dir,
    projectSlug: s.origen.project,
    permissionMode: "acceptEdits",
    allowedTools: PERMITIDO,
    disallowedTools: NEGADO,
  });
  const r = await patch(s, { estado: "implementando", runId: run.id, ramaTrabajo: rama, error: undefined });
  seguir(f, s.id, run.id, dir);
  return r;
}

function seguir(f: Frente, id: string, runId: string, dir: string): void {
  const t = setInterval(async () => {
    const run = getClaudeRun(runId);
    if (run?.status === "running") return;
    clearInterval(t);
    const s = await getSpec(f.id, id);
    if (!s || s.runId !== runId) return;
    try {
      const [n, stat, sucio, tasks] = await Promise.all([
        git(dir, ["rev-list", "--count", `${s.rama}..HEAD`]).catch(() => "0"),
        git(dir, ["diff", "--shortstat", `${s.rama}...HEAD`]).catch(() => ""),
        git(dir, ["status", "--porcelain"]).catch(() => ""),
        readFile(join(dir, "openspec", "changes", s.cambio, "tasks.md"), "utf8").catch(() => ""),
      ]);
      const p = tasksProgress(tasks);
      // Que la corrida acabe no es que el cambio esté: lo dicen las tareas y los commits.
      const commits = Number(n) || 0;
      const falta = [
        ...(run?.status === "done" ? [] : ["la corrida se detuvo antes de terminar"]),
        ...(p.hechas < p.total ? [`faltan ${p.total - p.hechas} de ${p.total} tareas`] : []),
        ...(commits === 0 ? ["no hay commits"] : []),
        ...(sucio.trim() ? ["quedaron archivos sin commit"] : []),
      ];
      const ok = falta.length === 0;
      const cierre = run?.lines.filter((l) => l.kind === "text").slice(1).at(-1)?.text.trim().slice(0, 1500);
      await patchSpec(f.id, id, ok ? { estado: "implementada", error: undefined, resuelta: new Date().toISOString() } : { estado: "fallo", error: `Quedó a medias: ${falta.join(", ")}.` });
      await postToFrente(
        f.id,
        [
          ok
            ? `Terminé «${s.titulo}» en la rama \`${s.ramaTrabajo}\` de ${s.repo}: ${p.total} tareas y ${commits} ${commits === 1 ? "commit" : "commits"}${stat ? ` (${stat.trim()})` : ""}. No subí nada.`
            : `«${s.titulo}» quedó a medias en la rama \`${s.ramaTrabajo}\` de ${s.repo}: ${falta.join(", ")}. Puedes volver a intentarlo desde la spec.`,
          ...(cierre ? [cierre] : []),
          `La carpeta es \`${dir}\`.`,
        ].join("\n\n"),
      );
    } catch (err) {
      console.error("[specs] al cerrar la corrida:", String(err).slice(0, 200));
    }
  }, 5_000);
}

export function pedirCambio(f: Frente, id: string, texto: string): Promise<R> {
  return con(f, id, async (s, ruta, base) => {
    if (s.estado !== "pendiente" && s.estado !== "borrador") return { ok: false, error: "Esa spec ya se decidió." };
    const m = await getMeeting(s.origen.project, s.origen.meetingId);
    const e = await enRama(f.id, ruta, s.rama, base, async (dir) => {
      const r = await escribirCambio(dir, f.nombre, {
        tipo: "amplia",
        cambio: s.cambio,
        titulo: s.titulo,
        que: s.resumen,
        correccion: texto,
        contexto: m ? juntaTexto(m, puntosDelActa(m, ownerFor(m.project_slug)), 30_000) : s.origen.cita,
      });
      await guardar(dir, s.cambio, `docs(openspec): ajustes a ${s.titulo}`);
      return r;
    });
    return patch(s, { titulo: e.titulo ?? s.titulo, resumen: e.resumen, criterios: e.criterios.length ? e.criterios : s.criterios, falta: e.falta, error: e.error, estado: e.error ? "borrador" : "pendiente" });
  });
}

/** Sube SOLO la rama de trabajo, sin forzar y sin abrir PR. La pide el dueño. */
export const subir = (f: Frente, id: string): Promise<R> =>
  con(f, id, async (s, ruta) => {
    if (s.estado !== "implementada" || !s.ramaTrabajo?.startsWith("feat/")) return { ok: false, error: "Todavía no hay una rama terminada para subir." };
    // Aquí sí corren los hooks del repo: un pre-push que falla tiene que frenar la subida.
    await git(ruta, ["push", "origin", `refs/heads/${s.ramaTrabajo}:refs/heads/${s.ramaTrabajo}`], 300_000, true);
    return patch(s, { subida: new Date().toISOString() });
  });

/** La rama se conserva: descartar no borra nada escrito. */
export const descartar = (f: Frente, id: string): Promise<R> =>
  con(f, id, (s) => (s.estado === "implementando" ? Promise.resolve({ ok: false, error: "Se está implementando." }) : patch(s, { estado: "descartada", resuelta: new Date().toISOString() })));

/** Tras un reinicio, una corrida que ya no existe no puede seguir «implementando». */
export async function cerrarHuerfanas(): Promise<void> {
  for (const f of loadFrentes()) {
    for (const s of await listSpecs(f.id)) {
      if (s.estado === "implementando" && !getClaudeRun(s.runId ?? "")) await patchSpec(f.id, s.id, { estado: "fallo", error: "El agente se reinició a mitad de la implementación. Lo hecho está en la rama." });
    }
  }
}
