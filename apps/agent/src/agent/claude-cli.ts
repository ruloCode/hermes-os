/**
 * Ejecuta el CLI real de Claude Code (`claude`) desde el agent server.
 *
 * Dos modos, ambos con Modelo + Esfuerzo + Modo de permisos configurables:
 *  1. Terminal.app real (interactiva)  → openClaudeTerminal()  vía osascript.
 *  2. Panel embebido (headless stream) → startClaudeRun() spawnea
 *     `claude -p --output-format stream-json` y transmite los eventos por SSE.
 *
 * Seguridad: los tres parámetros se validan contra allowlists y el prompt
 * viaja SIEMPRE como un único argumento (spawn con array, sin shell) o
 * escapado con comillas simples en el script temporal de Terminal.app.
 */
import { spawn, execFile, type ChildProcess } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { homedir, platform, tmpdir } from "node:os";
import { join, dirname, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { addTokens, assistantUsageDelta, parseModelUsage, ZERO_TOKENS, type ClaudeRunSummary, type RunTokenUsage, type SpendModel } from "@hermes/shared";
import { env } from "../env.js";
import { recordRunSpend } from "../usage.js";
import { notifyMac } from "../notify.js";
import { emit } from "../events.js";
import { startSession, finishSession, checkpointSession } from "./claude-sessions.js";
import { childEnv } from "./child-env.js";
import { knownModels, modelIdFor } from "./models.js";
import { registerOfficeWorker, setOfficeMode, setOfficeSpend } from "../office/state.js";
import { officeModeFromCli } from "@hermes/shared";
import { closeApprovalsFor, issueRunToken, revokeRunToken } from "../office/approvals.js";
import { startTrace } from "../office/trace.js";
import { capField, type CliRunConfig } from "@hermes/shared";

// ── Allowlists (rechaza cualquier valor no esperado) ───────────────────
// Alias, ids vigentes y anteriores (siguen activos en sesiones guardadas): todo
// sale del catálogo único (agent/models.ts), no de una lista a mano.
const MODELS = new Set(knownModels());
const EFFORTS = new Set(["low", "medium", "high", "xhigh", "max"]);
// Los modos del CLI (2.1.285): "auto" es el modo con clasificador (antes era
// un alias de acceptEdits en esta UI; ahora el CLI lo trae de verdad) y
// "manual" es el nombre nuevo de "default", que se sigue aceptando.
const PERMISSIONS = new Set(["default", "acceptEdits", "plan", "manual", "auto"]);
const PERMISSION_CLI_MAP: Record<string, string> = {};

export interface ClaudeExecOpts {
  prompt: string;
  model?: string;
  effort?: string;
  permissionMode?: string;
  /** Nombre del proyecto en foco → se antepone como contexto al prompt. */
  projectContext?: string;
  /** Directorio donde correr `claude` (repo del proyecto). Default: VAULT_PATH. */
  cwd?: string;
  /** Slug del proyecto para persistir la sesión (o "general"). */
  projectSlug?: string;
  /** Id estable de la sesión Hermes; se pasa como --session-id en corrida nueva. */
  sessionId?: string;
  /** Si se resume: id de sesión del CLI para `claude --resume <id>`. */
  resumeSdkSessionId?: string;
  /** Reglas del CLI que corren sin preguntar ("Bash(git commit:*)"), además del modo. */
  allowedTools?: string[];
  /** Reglas negadas aunque algo más las permita. */
  disallowedTools?: string[];
}

function sanitize(opts: ClaudeExecOpts) {
  const model = MODELS.has(opts.model ?? "") ? opts.model! : modelIdFor("cli.run");
  const effort = EFFORTS.has(opts.effort ?? "") ? opts.effort! : "high";
  // Sin modo explícito → "default" (pide permisos / deniega en headless).
  // Los disparos sin humano en el loop (voz, triage de reuniones, tareas)
  // no mandan permissionMode, así que NUNCA heredan acceptEdits solos.
  const requested = PERMISSIONS.has(opts.permissionMode ?? "")
    ? opts.permissionMode!
    : "default";
  const permissionMode = PERMISSION_CLI_MAP[requested] ?? requested;
  let prompt = (opts.prompt ?? "").trim();
  if (opts.projectContext) {
    prompt = `Contexto: enfócate en el proyecto "${opts.projectContext}".\n\n${prompt}`;
  }
  return { model, effort, permissionMode, prompt };
}

// Guardrails espejo de guardrails.ts para el CLI real: deny-list de Bash
// destructivo y lecturas sensibles, aplicada vía --settings en TODA invocación
// (el canUseTool del SDK no cubre esta ruta).
const GUARDRAIL_SETTINGS = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../claude-settings.json",
);

function commonFlags(s: { model: string; effort: string; permissionMode: string }): string[] {
  const flags = [
    "--model", s.model,
    "--effort", s.effort,
    "--permission-mode", s.permissionMode,
  ];
  if (existsSync(GUARDRAIL_SETTINGS)) flags.push("--settings", GUARDRAIL_SETTINGS);
  return flags;
}

// Puente de aprobaciones (office/approval-mcp.mjs): con él, lo que el run
// pediría permiso para hacer se le PREGUNTA al agente (y a ti en la Oficina) en
// vez de negarse solo. Va oculto al modelo (--disallowedTools): es del CLI, no
// una tool que el modelo deba llamar.
const APPROVAL_MCP = join(dirname(fileURLToPath(import.meta.url)), "../office/approval-mcp.mjs");
const APPROVAL_TOOL = "mcp__hermes-approval__ask";

function approvalFlags(runId: string, token: string, deny: string[] = []): string[] {
  if (!existsSync(APPROVAL_MCP)) return deny.length ? ["--disallowedTools", deny.join(",")] : [];
  const config = {
    mcpServers: {
      "hermes-approval": {
        command: process.execPath,
        args: [APPROVAL_MCP],
        env: {
          HERMES_APPROVAL_URL: `http://127.0.0.1:${env.PORT}`,
          HERMES_APPROVAL_TOKEN: token,
          HERMES_APPROVAL_RUN: runId,
        },
      },
    },
  };
  return [
    "--mcp-config", JSON.stringify(config),
    "--permission-prompt-tool", APPROVAL_TOOL,
    "--disallowedTools", [APPROVAL_TOOL, ...deny].join(","),
  ];
}

/**
 * Los CLAUDE.md que Claude Code carga para un cwd, con su regla documentada:
 * el del usuario (~/.claude/CLAUDE.md) y, de la raíz hacia el cwd, el
 * CLAUDE.md y CLAUDE.local.md de cada carpeta. Los de subcarpetas los carga al
 * leer archivos ahí (no al arrancar), y los @imports no se expanden aquí.
 */
export function claudeMdFor(cwd: string): CliRunConfig["claudeMd"] {
  const files: string[] = [join(homedir(), ".claude", "CLAUDE.md")];
  const chain: string[] = [];
  let dir = resolvePath(cwd);
  while (dir && dir !== dirname(dir)) {
    chain.unshift(dir);
    dir = dirname(dir);
  }
  for (const d of chain) files.push(join(d, "CLAUDE.md"), join(d, "CLAUDE.local.md"));
  const out: CliRunConfig["claudeMd"] = [];
  for (const f of [...new Set(files)]) {
    try {
      const c = capField(readFileSync(f, "utf8"));
      out.push({ path: f, content: c.value, ...(c.cut ? { cut: c.cut } : {}) });
    } catch {
      /* no existe */
    }
  }
  return out;
}

/** Los args tal como se pasan, con el token del puente de aprobaciones tapado (es una credencial viva del run). */
function argsForDisplay(args: string[]): string[] {
  return args.map((a) => a.replace(/("HERMES_APPROVAL_TOKEN"\s*:\s*")[^"]+(")/, "$1[token por run: oculto]$2"));
}

// Ubica el binario `claude` (el server puede no tener ~/.local/bin en PATH).
let cachedBin: string | null = null;
export function resolveClaudeBin(): string {
  if (cachedBin) return cachedBin;
  const candidates = [
    process.env.CLAUDE_BIN,
    join(process.env.HOME ?? "", ".local/bin/claude"),
    join(process.env.HOME ?? "", ".claude/local/claude"),
    "/opt/homebrew/bin/claude",
    "/usr/local/bin/claude",
    "/usr/bin/claude",
  ].filter(Boolean) as string[];
  for (const c of candidates) {
    try {
      if (existsSync(c)) return (cachedBin = c);
    } catch {
      /* sigue */
    }
  }
  return (cachedBin = "claude"); // fallback a PATH
}

const sq = (s: string) => `'${String(s).replace(/'/g, `'\\''`)}'`;

// ── Modo 1: Terminal.app real (interactiva) ────────────────────────────
export async function openClaudeTerminal(
  opts: ClaudeExecOpts,
): Promise<{ ok: boolean; error?: string }> {
  const s = sanitize(opts);
  if (!s.prompt) return { ok: false, error: "prompt vacío" };
  // Terminal.app + osascript: solo la Mac. En otra máquina se usa el panel
  // embebido (startClaudeRun), que es multiplataforma.
  if (platform() !== "darwin") {
    return {
      ok: false,
      error: `Abrir Terminal.app solo funciona en la Mac (esta máquina: ${env.MACHINE_NAME}). Usa la consola embebida.`,
    };
  }
  const bin = resolveClaudeBin();
  const cwd = env.VAULT_PATH || process.cwd();
  const flags = commonFlags(s).map(sq).join(" ");

  // Script temporal: evita el infierno de comillas anidadas de AppleScript y
  // mantiene el prompt fuera del shell (escapado con comillas simples).
  const script = `#!/bin/bash
cd ${sq(cwd)} || exit 1
echo "▸ Hermes → Claude Code (${s.model} · ${s.effort} · ${s.permissionMode})"
${sq(bin)} ${flags} -- ${sq(s.prompt)}
`;
  const file = join(tmpdir(), `hermes-claude-${randomUUID().slice(0, 8)}.sh`);
  await writeFile(file, script, { mode: 0o700 });

  const osa = `tell application "Terminal"
  activate
  do script "/bin/bash ${file}"
end tell`;

  return new Promise((resolve) => {
    execFile("osascript", ["-e", osa], (err) => {
      if (err) resolve({ ok: false, error: err.message });
      else resolve({ ok: true });
    });
  });
}

// ── Modo 2: panel embebido (headless, stream-json → SSE) ───────────────
export interface ClaudeLine {
  t: number;
  kind: "init" | "text" | "tool" | "result" | "done" | "error" | "raw";
  text: string;
}
interface ClaudeRun {
  id: string;
  status: "running" | "done" | "error";
  startedAt: string;
  model: string;
  effort: string;
  permissionMode: string;
  /** Prompt recortado, como etiqueta en el panel Orquestador. */
  title: string;
  exitCode?: number;
  /** Métricas del evento result del CLI (solo al terminar). */
  costUsd?: number;
  durationMs?: number;
  numTurns?: number;
  usage?: RunTokenUsage;
  /** Gasto por modelo (modelUsage del result): el tablero de gasto lo desglosa. */
  models?: SpendModel[];
  /** Tokens que reporta cada mensaje de la API mientras corre (el costo solo llega al final). */
  liveTokens: RunTokenUsage;
  seenMessages: Set<string>;
  spendPublishedAt: number;
  /** true si el run murió por killClaudeRun (para reportarlo distinto). */
  cancelled?: boolean;
  lines: ClaudeLine[];
  subscribers: Set<(line: ClaudeLine) => void>;
  proc?: ChildProcess;
  /** Id estable de la sesión Hermes (persistencia + UI). */
  sessionId: string;
  projectSlug: string;
  /** Id de sesión del CLI para el próximo `--resume` (se actualiza en init). */
  sdkSessionId?: string;
  /** Cuántas de run.lines ya se checkpointearon al disco (cursor). */
  persistedCount: number;
}

const runs = new Map<string, ClaudeRun>();
const MAX_LINES = 800;
const RUN_EVICT_MS = 5 * 60 * 1000; // evicta runs terminadas tras 5 min

function pushLine(run: ClaudeRun, line: ClaudeLine) {
  run.lines.push(line);
  if (run.lines.length > MAX_LINES) run.lines.shift();
  for (const fn of run.subscribers) {
    try {
      fn(line);
    } catch {
      /* subscriber caído */
    }
  }
}

// Vuelca al disco la cola de líneas aún no persistida (checkpoint). Mantiene la
// sesión "running": si el run se corta a mitad (crash/reinicio del agente), su
// transcript parcial ya quedó en disco y se puede ver/continuar.
function checkpointRun(run: ClaudeRun) {
  const tail = run.lines.slice(run.persistedCount);
  if (!tail.length) return;
  run.persistedCount = run.lines.length;
  void checkpointSession({
    id: run.sessionId,
    projectSlug: run.projectSlug,
    appendLines: tail,
    sdkSessionId: run.sdkSessionId,
  });
}

// Traduce un evento stream-json del CLI a una línea de terminal legible.
function eventToLines(ev: Record<string, unknown>): ClaudeLine[] {
  const now = Date.now();
  const out: ClaudeLine[] = [];
  const type = ev.type as string;
  if (type === "system" && (ev.subtype as string) === "init") {
    out.push({ t: now, kind: "init", text: `session ${String(ev.session_id ?? "").slice(0, 8)} lista` });
  } else if (type === "assistant") {
    const msg = (ev.message as Record<string, unknown>) ?? {};
    const content = (msg.content as Array<Record<string, unknown>>) ?? [];
    for (const block of Array.isArray(content) ? content : []) {
      if (block.type === "text" && block.text) {
        out.push({ t: now, kind: "text", text: String(block.text) });
      } else if (block.type === "tool_use") {
        // El plan de 'plan mode' viaja en el input de ExitPlanMode → mostrarlo completo.
        const inp = block.input as Record<string, unknown> | undefined;
        if (block.name === "ExitPlanMode" && inp && typeof inp.plan === "string") {
          out.push({ t: now, kind: "text", text: inp.plan });
          continue;
        }
        const input = JSON.stringify(block.input ?? {});
        out.push({
          t: now,
          kind: "tool",
          text: `${block.name} ${input.length > 160 ? input.slice(0, 160) + "…" : input}`,
        });
      }
    }
  } else if (type === "user") {
    const msg = (ev.message as Record<string, unknown>) ?? {};
    const content = (msg.content as Array<Record<string, unknown>>) ?? [];
    for (const block of Array.isArray(content) ? content : []) {
      if (block.type === "tool_result") {
        const raw =
          typeof block.content === "string" ? block.content : JSON.stringify(block.content ?? "");
        out.push({ t: now, kind: "result", text: raw.slice(0, 200) });
      }
    }
  } else if (type === "result") {
    const dur = ev.duration_ms ? `${Math.round((ev.duration_ms as number) / 100) / 10}s` : "";
    const turns = ev.num_turns != null ? `${ev.num_turns} turnos` : "";
    const meta = [turns, dur].filter(Boolean).join(" · ");
    out.push({ t: now, kind: "done", text: `terminado${meta ? ` (${meta})` : ""}` });
  }
  return out;
}

/**
 * Lo mismo que eventToLines, pero al bus de actividad: cada tool, texto y
 * resultado del run sale como evento con taskId = run.id. Antes un run de
 * claude -p solo avisaba al empezar y al terminar; ahora el feed, las
 * sparklines y la Oficina lo ven trabajar tool por tool.
 */
function emitRunActivity(run: ClaudeRun, ev: Record<string, unknown>) {
  const type = ev.type as string;
  if (type !== "assistant" && type !== "user") return;
  const msg = (ev.message as Record<string, unknown>) ?? {};
  const content = (msg.content as Array<Record<string, unknown>>) ?? [];
  for (const block of Array.isArray(content) ? content : []) {
    if (type === "assistant" && block.type === "text" && block.text) {
      emit({ kind: "text", taskId: run.id, detail: String(block.text).slice(0, 200) });
    } else if (type === "assistant" && block.type === "tool_use") {
      emit({
        kind: "tool_call",
        taskId: run.id,
        toolName: String(block.name ?? "tool"),
        detail: JSON.stringify(block.input ?? {}).slice(0, 300),
      });
    } else if (type === "user" && block.type === "tool_result") {
      const raw = typeof block.content === "string" ? block.content : JSON.stringify(block.content ?? "");
      emit({ kind: "tool_result", taskId: run.id, detail: raw.slice(0, 200) });
    }
  }
}

export function startClaudeRun(opts: ClaudeExecOpts): ClaudeRun {
  const s = sanitize(opts);
  const bin = resolveClaudeBin();
  const cwd = opts.cwd || env.VAULT_PATH || process.cwd();
  const projectSlug = opts.projectSlug || "general";
  const sessionId = opts.sessionId || randomUUID();
  const isResume = !!opts.resumeSdkSessionId;
  const sdk = opts.resumeSdkSessionId || sessionId;
  const run: ClaudeRun = {
    id: randomUUID().slice(0, 8),
    status: "running",
    startedAt: new Date().toISOString(),
    model: s.model,
    effort: s.effort,
    permissionMode: s.permissionMode,
    title: s.prompt.slice(0, 120),
    lines: [],
    subscribers: new Set(),
    sessionId,
    projectSlug,
    sdkSessionId: sdk,
    persistedCount: 0,
    liveTokens: { ...ZERO_TOKENS },
    seenMessages: new Set(),
    spendPublishedAt: 0,
  };
  runs.set(run.id, run);
  registerOfficeWorker({ id: run.id, source: "run", project: projectSlug, title: s.prompt, sessionId });

  pushLine(run, {
    t: Date.now(),
    kind: "init",
    text: `claude -p · ${s.model} · esfuerzo ${s.effort} · ${s.permissionMode}${isResume ? " · resume" : ""}`,
  });
  // Eco del prompt en el transcript → al reabrir la sesión se reconoce.
  pushLine(run, { t: Date.now(), kind: "text", text: `❯ ${s.prompt.slice(0, 300)}` });

  // Registra/toca la sesión en disco (aparece en la lista aun mientras corre).
  void startSession({
    id: sessionId,
    projectSlug,
    title: s.prompt,
    model: s.model,
    effort: s.effort,
    permissionMode: s.permissionMode,
    cwd,
    sdkSessionId: sdk,
    isResume,
  });

  const approvalToken = issueRunToken(run.id);
  const args = [
    ...commonFlags(s),
    "-p",
    "--output-format", "stream-json",
    "--verbose",
    ...(opts.allowedTools?.length ? ["--allowedTools", opts.allowedTools.join(",")] : []),
    ...approvalFlags(run.id, approvalToken, opts.disallowedTools),
  ];
  // Resume por id previo, o asigna un id nuevo a esta sesión.
  if (opts.resumeSdkSessionId) args.push("--resume", opts.resumeSdkSessionId);
  else args.push("--session-id", sessionId);
  // `--` cierra las opciones: un prompt que empiece con "-" no se lee como flag.
  args.push("--", s.prompt);

  // Traza completa del run: el stream-json CRUDO (init entero incluido) + lo que
  // Hermes controla de la invocación. El prompt base de Claude Code no se expone.
  const trace = startTrace({ id: run.id, source: "cli", title: s.prompt, project: projectSlug });
  const shown = argsForDisplay(args);
  const mcpAt = shown.indexOf("--mcp-config");
  trace.setPrompt({
    kind: "cli",
    args: shown,
    cwd,
    model: s.model,
    effort: s.effort,
    permissionMode: s.permissionMode,
    claudeMd: claudeMdFor(cwd),
    settings: existsSync(GUARDRAIL_SETTINGS) ? readFileSync(GUARDRAIL_SETTINGS, "utf8") : undefined,
    mcpConfig: mcpAt >= 0 ? shown[mcpAt + 1] : undefined,
    prompt: s.prompt,
  });

  let proc: ChildProcess;
  try {
    // stdin cerrado ('ignore') → claude -p no espera 3s por datos por tubería.
    // env saneado (child-env.ts): un run corre con permisos de escritura sobre
    // ~/dev, así que heredar el .env entero le daría al modelo las llaves de
    // Supabase, Linear y ElevenLabs con solo ejecutar `env`.
    proc = spawn(bin, args, { cwd, env: childEnv(), stdio: ["ignore", "pipe", "pipe"] });
  } catch (err) {
    run.status = "error";
    pushLine(run, { t: Date.now(), kind: "error", text: `no se pudo iniciar claude: ${String(err)}` });
    trace.error(`No se pudo iniciar claude: ${String(err)}`);
    trace.end();
    void finishSession({
      id: run.sessionId,
      projectSlug: run.projectSlug,
      newLines: run.lines.slice(run.persistedCount),
      status: "error",
      sdkSessionId: run.sdkSessionId,
    });
    return run;
  }
  run.proc = proc;

  // setEncoding('utf8') → los chunks llegan ya decodificados y un carácter
  // multibyte (á, ñ, emoji) partido entre chunks no se corrompe.
  proc.stdout?.setEncoding("utf8");
  proc.stderr?.setEncoding("utf8");

  let buffer = "";
  proc.stdout?.on("data", (chunk: string) => {
    buffer += chunk;
    let nl: number;
    while ((nl = buffer.indexOf("\n")) !== -1) {
      const raw = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!raw) continue;
      try {
        const ev = JSON.parse(raw);
        trace.ingest(ev);
        // El init reporta el session_id real del CLI → lo adoptamos para resume
        // (cubre el caso en que el CLI forkee a un id distinto del asignado).
        if (ev?.type === "system" && ev?.subtype === "init" && typeof ev.session_id === "string") {
          run.sdkSessionId = ev.session_id;
        }
        // El modo REAL de la sesión (al arrancar y cuando cambia: un plan
        // aprobado pasa a auto). Con Haiku, "auto" arranca como default: la
        // oficina muestra lo que el CLI dice, no lo que se pidió.
        if (ev?.type === "system" && (ev?.subtype === "init" || ev?.subtype === "status") && ev.permissionMode) {
          setOfficeMode(run.id, officeModeFromCli(ev.permissionMode));
        }
        // Métricas reales del run (costo/duración/turnos) → Orquestador y
        // acumulado diario. El CLI las reporta solo en el evento result final.
        if (ev?.type === "result") {
          if (typeof ev.total_cost_usd === "number") run.costUsd = ev.total_cost_usd;
          if (typeof ev.duration_ms === "number") run.durationMs = ev.duration_ms;
          if (typeof ev.num_turns === "number") run.numTurns = ev.num_turns;
          // Tokens del run (antes se descartaban): alimentan el acumulado
          // diario y el espejo en task_executions.
          if (ev.usage && typeof ev.usage === "object") {
            run.usage = {
              inputTokens: Number(ev.usage.input_tokens) || 0,
              outputTokens: Number(ev.usage.output_tokens) || 0,
              cacheCreationTokens: Number(ev.usage.cache_creation_input_tokens) || 0,
              cacheReadTokens: Number(ev.usage.cache_read_input_tokens) || 0,
            };
          }
          run.models = parseModelUsage(ev.modelUsage);
          setOfficeSpend(run.id, {
            costUsd: run.costUsd,
            tokens: run.usage ?? run.liveTokens,
            models: run.models.map((m) => m.model),
            final: true,
          });
        } else if (ev?.type === "assistant") {
          // Tokens reales de cada mensaje de la API (el costo lo da el CLI solo al terminar).
          const delta = assistantUsageDelta(ev, run.seenMessages);
          if (delta) {
            run.liveTokens = addTokens(run.liveTokens, delta);
            const now = Date.now();
            if (now - run.spendPublishedAt > 1500) {
              run.spendPublishedAt = now;
              setOfficeSpend(run.id, { tokens: run.liveTokens, final: false });
            }
          }
        }
        for (const line of eventToLines(ev)) pushLine(run, line);
        emitRunActivity(run, ev);
      } catch {
        pushLine(run, { t: Date.now(), kind: "raw", text: raw.slice(0, 200) });
      }
    }
    // Checkpoint periódico: un run cortado a mitad conserva su transcript.
    if (run.lines.length - run.persistedCount >= 12) checkpointRun(run);
  });
  proc.stderr?.on("data", (chunk: string) => {
    const text = chunk.trim();
    if (text) pushLine(run, { t: Date.now(), kind: "error", text: text.slice(0, 200) });
    // stderr suele traer avisos, no fallos del loop: entra a la traza sin contar como error.
    if (text) trace.error(`stderr: ${text}`, false);
  });
  proc.on("error", (err) => {
    run.status = "error";
    pushLine(run, { t: Date.now(), kind: "error", text: String(err.message) });
    trace.error(`El proceso falló: ${err.message}`);
  });
  // Checkpoint por tiempo: aunque el run sea corto, su transcript queda en disco
  // a los pocos segundos (un corte/reinicio pierde a lo sumo ~3s de líneas).
  const ckptTimer = setInterval(() => checkpointRun(run), 3000);
  proc.on("close", (code) => {
    clearInterval(ckptTimer);
    // Lo que esperaba permiso se cierra sin ejecutarse y el token deja de servir.
    closeApprovalsFor(run.id);
    revokeRunToken(approvalToken);
    run.exitCode = code ?? undefined;
    if (run.status !== "error") run.status = code === 0 ? "done" : "error";
    if (run.cancelled) trace.error("Cancelado por el usuario", false);
    else if (code !== 0) trace.error(`El proceso de claude terminó con código ${code ?? "?"}`);
    trace.end();
    pushLine(run, {
      t: Date.now(),
      kind: run.status === "done" ? "done" : "error",
      text: `proceso finalizó (código ${code ?? "?"})`,
    });
    // Cierra el loop: suma al gasto del día (y al registro por run del tablero
    // de gasto de la Oficina) y avisa aunque nadie mire el dashboard.
    recordRunSpend({
      ts: new Date().toISOString(),
      id: run.id,
      source: "run",
      project: run.projectSlug,
      title: run.title,
      costUsd: run.costUsd ?? null,
      tokens: run.usage ?? (run.liveTokens.outputTokens ? run.liveTokens : null),
      models: run.models ?? [],
      durationMs: run.durationMs,
      status: run.status === "done" ? "done" : "error",
    });
    const meta = [
      run.costUsd != null ? `$${run.costUsd.toFixed(2)}` : null,
      run.durationMs != null ? `${Math.round(run.durationMs / 1000)}s` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    notifyMac(
      run.projectSlug,
      run.cancelled
        ? `⏹ run cancelado: ${run.title.slice(0, 80)}`
        : run.status === "done"
          ? `✅ terminó${meta ? ` (${meta})` : ""}: ${run.title.slice(0, 80)}`
          : `❌ falló (código ${code ?? "?"}): ${run.title.slice(0, 80)}`,
    );
    // Cierre en el bus de actividad → Toasts del dashboard y anuncio por voz
    // (VoiceEventsBridge). Antes solo las tareas del SDK emitían task_done, así
    // que un run de Claude Code terminaba en silencio para la UI y la voz.
    const preview =
      [...run.lines]
        .reverse()
        .find((l) => l.kind === "text" && !l.text.startsWith("❯ "))
        ?.text.slice(0, 200) ?? run.title.slice(0, 120);
    emit({
      kind: run.status === "done" ? "task_done" : "error",
      taskId: run.id,
      toolName: `claude(${run.projectSlug})`,
      detail: run.cancelled
        ? `cancelado: ${run.title.slice(0, 100)}`
        : run.status === "done"
          ? `${meta ? `${meta} · ` : ""}${preview}`
          : `falló (código ${code ?? "?"}): ${run.title.slice(0, 100)}`,
    });
    // Persiste el transcript en la sesión (para reabrirla/listarla luego).
    void finishSession({
      id: run.sessionId,
      projectSlug: run.projectSlug,
      newLines: run.lines.slice(run.persistedCount),
      status: run.status === "done" ? "done" : "error",
      sdkSessionId: run.sdkSessionId,
    });
    // Libera el handle muerto y programa la evicción (deja ventana para que
    // una reconexión SSE tardía todavía pueda re-transmitir el historial).
    run.proc = undefined;
    setTimeout(() => runs.delete(run.id), RUN_EVICT_MS);
  });

  return run;
}

export function getClaudeRun(id: string): ClaudeRun | undefined {
  return runs.get(id);
}

/**
 * Resumen de todos los runs vivos (en curso o terminados hace <5 min, ver
 * RUN_EVICT_MS), ordenados del más reciente al más antiguo. Alimenta el panel
 * Orquestador del dashboard (GET /claude/runs).
 */
export function listClaudeRuns(): ClaudeRunSummary[] {
  return [...runs.values()]
    .map((run) => ({
      id: run.id,
      sessionId: run.sessionId,
      projectSlug: run.projectSlug,
      title: run.title,
      status: run.status,
      startedAt: run.startedAt,
      model: run.model,
      effort: run.effort,
      toolCalls: run.lines.filter((l) => l.kind === "tool").length,
      exitCode: run.exitCode,
      costUsd: run.costUsd,
      durationMs: run.durationMs,
      numTurns: run.numTurns,
      usage: run.usage,
      // Último texto del asistente como preview del resultado (sin el eco
      // "❯ prompt" que también es kind text).
      lastText: [...run.lines]
        .reverse()
        .find((l) => l.kind === "text" && !l.text.startsWith("❯ "))
        ?.text.slice(0, 160),
    }))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/**
 * Cancela un run en curso: SIGTERM y, si el proceso sigue vivo a los 5s,
 * SIGKILL. El handler `close` existente se encarga de persistir la sesión,
 * sumar el gasto y notificar.
 */
export function killClaudeRun(id: string): { ok: boolean; error?: string } {
  const run = runs.get(id);
  if (!run) return { ok: false, error: "run no encontrada" };
  if (run.status !== "running" || !run.proc) {
    return { ok: false, error: "el run ya no está corriendo" };
  }
  run.cancelled = true;
  run.status = "error"; // close respeta un status error ya fijado
  pushLine(run, { t: Date.now(), kind: "error", text: "cancelado por el usuario" });
  const proc = run.proc;
  try {
    proc.kill("SIGTERM");
  } catch (err) {
    return { ok: false, error: String(err).slice(0, 200) };
  }
  // proc.killed solo indica que YA se le envió una señal (el SIGTERM de
  // arriba), no que murió: la señal de vida real es exitCode === null.
  const hardKill = setTimeout(() => {
    try {
      if (proc.exitCode === null) proc.kill("SIGKILL");
    } catch {
      /* ya murió */
    }
  }, 5000);
  proc.once("close", () => clearTimeout(hardKill));
  return { ok: true };
}

export function subscribeClaudeRun(
  id: string,
  onLine: (line: ClaudeLine) => void,
): (() => void) | null {
  const run = runs.get(id);
  if (!run) return null;
  run.subscribers.add(onLine);
  return () => run.subscribers.delete(onLine);
}
