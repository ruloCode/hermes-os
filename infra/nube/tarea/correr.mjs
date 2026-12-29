// Corre UNA tarea dentro del contenedor y deja en /salida el resumen y los cambios como parche.
// No sube nada: el contenedor no tiene credenciales de GitHub.
import { execFileSync } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";
import { query } from "@anthropic-ai/claude-agent-sdk";

const git = (...args) =>
  execFileSync("git", ["-C", "/repo", ...args], { maxBuffer: 200 * 1024 * 1024 });
const base = git("rev-parse", "HEAD").toString().trim();
const inicio = Date.now();
let resultado = { ok: false, resumen: "El agente no terminó." };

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
let modelo;

try {
  for await (const m of query({
    prompt: process.env.PEDIDO,
    options: {
      cwd: "/repo",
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
          "termina con un resumen corto en español: qué cambió, qué probaste y qué falta.",
      },
    },
  })) {
    if (m.type === "system" && m.subtype === "init") modelo = m.model;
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

git("add", "-A");
const parche = git("diff", "--cached", "--binary", base);
writeFileSync("/salida/cambios.patch", parche);
const archivos = git("diff", "--cached", "--name-only", base).toString().trim().split("\n");
writeFileSync(
  "/salida/resultado.json",
  JSON.stringify(
    { ...resultado, modelo, base, archivos: archivos.filter(Boolean), segundos: Math.round((Date.now() - inicio) / 1000) },
    null,
    2,
  ),
);
process.exit(resultado.ok ? 0 : 1);
