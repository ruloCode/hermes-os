/**
 * El MCP que ve el agente: reenvía a la app conectada. Aquí, y no en el prompt,
 * se decide si ese agente puede usarla y si un cambio tiene el sí del dueño.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CallToolRequestSchema, ListToolsRequestSchema, type CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { AppCatalogo } from "./catalogo.js";
import { escribe, type Apps } from "./apps.js";
import { decisiones, motivo } from "./decisiones.js";
import { pedirPermiso, type Respuesta } from "./permisos.js";

const texto = (t: string, isError = true): CallToolResult => ({ content: [{ type: "text", text: t }], ...(isError ? { isError } : {}) });

export async function usarApp(
  apps: Apps,
  a: AppCatalogo,
  frente: string,
  herramienta: string,
  args: Record<string, unknown>,
  /** null = nadie puede contestar aquí (teléfono, voz). */
  preguntar: ((d: Parameters<typeof pedirPermiso>[0]) => Promise<Respuesta>) | null,
  signal?: AbortSignal,
): Promise<CallToolResult> {
  const puede = () => apps.de(frente).some((x) => x.id === a.id);
  if (!puede()) return texto(`Este agente ya no puede usar ${a.nombre}.`);
  const t = apps.herramientas(a.id).find((x) => x.name === herramienta);
  if (!t) return texto(`${a.nombre} no tiene esa herramienta.`);
  if (escribe(t)) {
    if (!preguntar) return texto(`Los cambios en ${a.nombre} se aprueban en la conversación de la web. No se hizo nada: díselo al dueño.`);
    const r = await preguntar({ frente, app: a.nombre, herramienta: t.title ?? t.annotations?.title ?? t.name, descripcion: (t.description ?? "").split("\n")[0].slice(0, 200), args });
    if (r === "no") return texto("El dueño dijo que no. No se hizo nada: no lo intentes por otra vía.");
    if (r === "nadie") return texto("El dueño no respondió a tiempo. No se hizo nada: dile qué quedó pendiente.");
    if (r === "guardada") return texto("El dueño no contestó todavía. La petición exacta quedó guardada y la puede permitir después: si lo hace, Hermes la ejecuta sola. No la repitas; di que quedó esperando su decisión y termina.");
    // Pudo quitarle la app mientras esperaba.
    if (!puede()) return texto(`Este agente ya no puede usar ${a.nombre}.`);
  }
  try {
    return await apps.llamar(a.id, herramienta, args, signal);
  } catch (err) {
    return texto(`${a.nombre} falló: ${err instanceof Error ? err.message.slice(0, 400) : "sin detalle"}`);
  }
}

export function puenteDeApp(apps: Apps, a: AppCatalogo, frente: string, conQuienPreguntar: boolean) {
  const instance = new McpServer({ name: a.id, version: "1.0.0" }, { capabilities: { tools: {} } });
  instance.server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: apps.herramientas(a.id) }));
  instance.server.setRequestHandler(CallToolRequestSchema, async (req, extra) =>
    usarApp(apps, a, frente, req.params.name, req.params.arguments ?? {}, conQuienPreguntar
      ? (d) =>
          pedirPermiso(d, {
            signal: extra.signal,
            alVencer: () => void decisiones.agregar({ frente, appId: a.id, app: a.nombre, herramienta: req.params.name, titulo: d.herramienta, descripcion: d.descripcion, args: d.args, porque: motivo.de(frente) }),
          })
      : null, extra.signal),
  );
  return { type: "sdk" as const, name: a.id, instance };
}
