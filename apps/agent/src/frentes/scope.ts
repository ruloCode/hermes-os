/**
 * Hasta dónde llega el agente de un frente: sus repos y las notas de sus
 * proyectos. Lo que es de otro frente se niega ANTES de ejecutar la tool (hook
 * PreToolUse), no solo en el prompt: Read y las tools de Hermes corren sin
 * preguntar y nunca pasarían por canUseTool.
 */
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, relative, resolve } from "node:path";
import type { HookCallbackMatcher } from "@anthropic-ai/claude-agent-sdk";
import type { FrenteServidor } from "@hermes/shared";

export interface TurnScope {
  /** Nombre visible del frente (para el motivo). */
  nombre: string;
  /** Carpetas que puede leer. */
  roots: string[];
  /** Carpetas donde puede escribir (notas de sus proyectos). */
  writable: string[];
  /** Slugs de sus proyectos. */
  projects: string[];
  /** Todo lo que hay en esta máquina es suyo (la nube solo tiene notas personales): puede buscar en todas las notas. */
  todo?: boolean;
  /** Su servidor, si tiene (frentes/servidor.ts). */
  servidor?: { frente: string; config: FrenteServidor };
}

/** Tools de Hermes que leen o escriben sobre un proyecto: tienen que nombrar uno del frente. */
const PROJECT_TOOLS = new Set(
  ["search_knowledge", "search_meetings", "meetings_digest", "get_project_status", "update_project_note", "query_code_graph", "list_linear_issues", "create_linear_issue", "save_memory", "schedule_task"].map(
    (t) => `mcp__hermes__${t}`,
  ),
);
/** Tools que recorren todo sin forma de acotarlas a un proyecto. */
const GLOBAL_TOOLS = new Set(["search_vault", "search_memory", "get_recent_activity"].map((t) => `mcp__hermes__${t}`));
const GIT_READ = /^git(\s+(-C\s+("[^"]+"|'[^']+'|[\w./~-]+)|--no-pager))*\s+(log|show|diff|status|blame|branch(\s+(-a|-r|-v|-vv|--list))*\s*$|shortlog|ls-files|rev-parse|describe|grep)\b/;

function real(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return p; // no existe: se decide por la ruta escrita
  }
}

export const inside = (path: string, roots: string[]) =>
  roots.some((root) => {
    const rel = relative(real(root), real(path));
    return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
  });

/** El motivo para negar la tool, o null si puede correr. */
export function scopeDenial(scope: TurnScope, cwd: string, tool: string, input: Record<string, unknown>): string | null {
  const abs = (p: unknown) => {
    const s = String(p ?? "").replace(/^~(?=\/|$)/, homedir());
    return resolve(cwd, s);
  };
  const outside = `Eso está fuera del frente ${scope.nombre}. Este agente solo trabaja con sus repos y las notas de sus proyectos.`;
  if (tool === "Read") return inside(abs(input.file_path), scope.roots) ? null : outside;
  if (tool === "Glob" || tool === "Grep") {
    const pattern = String((tool === "Glob" ? input.pattern : input.glob) ?? "");
    if (isAbsolute(pattern) || pattern.startsWith("~") || pattern.split("/").includes("..")) return outside;
    return inside(input.path ? abs(input.path) : cwd, scope.roots) ? null : outside;
  }
  if (tool === "Write" || tool === "Edit" || tool === "NotebookEdit") {
    return inside(abs(input.file_path ?? input.notebook_path), scope.writable)
      ? null
      : "En esta conversación no se cambia código: solo las notas del proyecto. El código se cambia desde una spec aprobada.";
  }
  if (tool === "Bash") {
    const cmd = String(input.command ?? "").trim();
    const dir = /-C\s+("([^"]+)"|'([^']+)'|([\w./~-]+))/.exec(cmd);
    const target = dir ? (dir[2] ?? dir[3] ?? dir[4]) : ".";
    if (/[;&|`$<>\n\\]/.test(cmd) || /--(output|ext-diff|open-files-in-pager|no-index)|\s-O/.test(cmd) || !GIT_READ.test(cmd)) {
      return "Aquí solo se puede consultar git (log, show, diff, status, blame, grep), un comando a la vez.";
    }
    const escapes = cmd.split(/\s+/).some((w) => w.replace(/^["']/, "").startsWith("../") || (w.startsWith("/") && !inside(w, scope.roots)));
    return !escapes && inside(abs(target), scope.roots) ? null : outside;
  }
  if (scope.todo) return null;
  if (GLOBAL_TOOLS.has(tool)) return "Esa búsqueda recorre todos los proyectos. Usa search_knowledge o search_meetings con `project`.";
  if (PROJECT_TOOLS.has(tool)) {
    const project = String(input.project ?? "").toLowerCase();
    if (!project) return `Di de qué proyecto: \`project\` es uno de ${scope.projects.join(", ")}.`;
    return scope.projects.some((p) => p.toLowerCase() === project) ? null : outside;
  }
  return null;
}

export function scopeHook(scope: TurnScope, cwd: string): HookCallbackMatcher {
  return {
    hooks: [
      async (input) => {
        if (input.hook_event_name !== "PreToolUse") return { continue: true };
        const reason = scopeDenial(scope, input.cwd || cwd, input.tool_name, (input.tool_input ?? {}) as Record<string, unknown>);
        if (!reason) return { continue: true };
        return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } };
      },
    ],
  };
}
