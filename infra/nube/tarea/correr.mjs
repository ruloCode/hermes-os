// Corre UNA vuelta de una tarea dentro del contenedor y deja en /salida el resumen y los cambios como parche.
// No sube nada: el contenedor no tiene credenciales de GitHub.
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { query } from "@anthropic-ai/claude-agent-sdk";

const git = (...args) =>
  execFileSync("git", ["-C", "/repo", ...args], { maxBuffer: 200 * 1024 * 1024 });
const base = git("rev-parse", "HEAD").toString().trim();
const inicio = Date.now();
let resultado = { ok: false, resumen: "El agente no terminó." };
let modelo;
let sesion = process.env.SESION || undefined;

/** Una línea por paso: el servidor las publica y Hermes las muestra en vivo. */
const paso = (tipo, texto) => {
  const limpio = String(texto ?? "").replaceAll("/repo/", "").trim().slice(0, 400);
  if (limpio) appendFileSync("/salida/avance.jsonl", JSON.stringify({ at: Date.now(), tipo, texto: limpio }) + "\n");
};
const VERBOS = { Read: "Lee", Edit: "Edita", Write: "Escribe", Grep: "Busca", Glob: "Busca archivos", Bash: "Corre" };
function contar(b) {
  if (b.type === "text") return paso("texto", b.text);
  if (b.type !== "tool_use") return;
  const i = b.input ?? {};
  paso("accion", `${VERBOS[b.name] ?? b.name} ${i.description ?? i.file_path ?? i.pattern ?? i.command ?? ""}`);
}

// El SDK solo carga CLAUDE.md: un repo que trae sus reglas en AGENTS.md las perdería.
const reglas =
  existsSync("/repo/AGENTS.md") && !existsSync("/repo/CLAUDE.md")
    ? `\n\nReglas de este repo (AGENTS.md):\n${readFileSync("/repo/AGENTS.md", "utf8").slice(0, 30_000)}`
    : "";

async function turno(prompt) {
  resultado = { ok: false, resumen: "El agente no terminó." };
  try {
    for await (const m of query({
      prompt,
      options: {
        cwd: "/repo",
        resume: sesion,
        model: process.env.MODELO || "sonnet",
        maxTurns: Number(process.env.MAX_TURNOS || 60),
        // El límite real es el contenedor: desechable, sin llaves de Hermes ni acceso a la red privada.
        permissionMode: "bypassPermissions",
        allowDangerouslySkipPermissions: true,
        settingSources: ["project"],
        systemPrompt: {
          type: "preset",
          preset: "claude_code",
          append:
            "Trabajas en un clon desechable. No hagas commit ni push. Corre las pruebas que apliquen y " +
            "termina con un resumen corto en español: qué cambió, qué probaste y qué falta. El dueño puede " +
            "responderte después y sigues en esta misma conversación: si las reglas del repo piden su " +
            "aprobación, o te falta una decisión suya, detente y pídesela en el resumen. Nunca apruebes por él." +
            reglas,
        },
      },
    })) {
      if (m.type === "system" && m.subtype === "init") {
        modelo = m.model;
        sesion = m.session_id;
      }
      if (m.type === "assistant") for (const b of m.message.content) contar(b);
      if (m.type === "result")
        resultado = {
          ok: m.subtype === "success" && !m.is_error,
          resumen: m.result ?? m.subtype,
          turnos: m.num_turns,
        };
    }
  } catch (e) {
    resultado = { ok: false, resumen: String(e?.message ?? e).slice(0, 500) };
  }
  // Lo que entra al parche es lo que dejó el agente; lo que genere la comprobación, no.
  git("add", "-A");
}

/** La comprobación del repo la pone el dueño en la configuración, no el agente. Corre sin la clave de Claude. */
function comprobar() {
  const comando = process.env.COMPROBAR;
  if (!comando || !git("diff", "--cached", "--name-only", base).toString().trim()) return undefined;
  paso("accion", `Comprueba ${comando}`);
  const { CLAUDE_CODE_OAUTH_TOKEN: _, ...env } = process.env;
  const r = spawnSync("bash", ["-c", comando], { cwd: "/repo", env, timeout: 8 * 60_000, encoding: "utf8", maxBuffer: 50 * 1024 * 1024 });
  const ok = r.status === 0;
  paso("texto", ok ? "La comprobación pasó." : "La comprobación falló.");
  return { ok, comando, ...(ok ? {} : { salida: `${r.stdout ?? ""}\n${r.stderr ?? ""}`.trim().slice(-4000) || "Pasó el límite de 8 minutos." }) };
}

await turno(process.env.PEDIDO);
let comprobacion = resultado.ok ? comprobar() : undefined;
if (comprobacion && !comprobacion.ok) {
  // Una sola oportunidad de arreglarlo; si vuelve a fallar, se muestra tal cual.
  const antes = resultado.resumen;
  await turno(
    `La comprobación del repo falló (${comprobacion.comando}). Si la causa son tus cambios, arréglala sin debilitar ni saltar pruebas; ` +
      `si ya fallaba antes, dilo. Termina con el resumen completo de la tarea.\n\n${comprobacion.salida}`,
  );
  if (!resultado.ok) resultado = { ...resultado, resumen: `${antes}\n\nNo alcanzó a arreglar la comprobación: ${resultado.resumen}` };
  comprobacion = comprobar();
}

const parche = git("diff", "--cached", "--binary", base);
writeFileSync("/salida/cambios.patch", parche);
const archivos = git("diff", "--cached", "--name-only", base).toString().trim().split("\n");
writeFileSync(
  "/salida/resultado.json",
  JSON.stringify(
    { ...resultado, modelo, base, sesion, comprobacion, archivos: archivos.filter(Boolean), segundos: Math.round((Date.now() - inicio) / 1000) },
    null,
    2,
  ),
);
process.exit(resultado.ok ? 0 : 1);
