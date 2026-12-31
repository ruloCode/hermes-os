/**
 * Responde un mensaje de la conversación de un agente. Es lo mismo que hace
 * `/v1/chat/completions` para el teléfono, pero contando por eventos y sin
 * depender de que quien preguntó siga conectado.
 */
import { join } from "node:path";
import { recortarProceso } from "@hermes/shared";
import { getSdkSession, runAgentTurn, saveSdkSession } from "../agent/session.js";
import { chatModel } from "../agent/models.js";
import { abrirTurno } from "../conectores/imagenes.js";
import { soltarPermisos } from "../conectores/permisos.js";
import { DATA_DIR, appendTurn } from "../conversations.js";
import { turnoDesde } from "../finance/guard.js";
import { reviewTurnInBackground } from "../learning/review.js";
import { runLocalTurn } from "../local-llm/chat.js";
import { isLocalMode } from "../local-llm/server.js";
import { adjuntosDelTurno } from "./adjuntos.js";
import { conversationKey, frenteSession, frenteTurn } from "./conversation.js";
import { ideasEnEspanol } from "./ideas.js";
import { crearTurnos, type Correr, type Guardar } from "./turnos.js";

const correr: Correr = async (frente, m, directo, signal) => {
  const ideas = ideasEnEspanol(directo, signal);
  const { emitir } = ideas;
  const front = await frenteTurn(frente, getSdkSession);
  if (!front) throw new Error("Ese agente ya no existe.");
  const adj = await adjuntosDelTurno(frente, m.adjuntos.map((a) => a.id));
  if (isLocalMode()) {
    if (adj) throw new Error("En modo avión no se pueden abrir adjuntos.");
    await runLocalTurn({
      messages: [{ role: "user", content: m.texto }],
      project: front.project,
      onTool: (s) => emitir({ k: "paso", ...s }),
      onDelta: (d) => emitir({ k: "texto", d }),
      signal,
    });
    return;
  }
  // El turno espera un sí del dueño: si se corta, ese sí ya no puede ejecutar nada.
  signal.addEventListener("abort", () => soltarPermisos(frente), { once: true });
  const imagenes = abrirTurno(frente, (a) => emitir({ k: "imagen", a }), signal, (que) => emitir({ k: "creando", que }));
  const origen = turnoDesde(m.desde);
  const nota = [front.note, origen.nota, adj?.nota].filter(Boolean).join("\n");
  const pasos: string[] = [];
  let texto = "";
  try {
    const r = await runAgentTurn({
      prompt: `${nota}\n\n${m.texto || "Mira lo que adjunté."}`,
      model: chatModel(m.modelo),
      resumeSessionId: await getSdkSession(front.session),
      channel: "chat",
      clientSession: front.session,
      client: origen.client,
      disallowedTools: origen.disallowedTools,
      // Los permisos se ven en la conversación, en la Mac y en el teléfono.
      pidePermiso: true,
      userText: m.texto,
      project: front.project,
      scope: front.scope,
      frente,
      cwd: front.cwd,
      onThinking: (d, nueva) => emitir({ k: "idea", d, nueva }),
      onTool: (s) => {
        // Cargar la definición de una herramienta es plomería, no un paso de la respuesta.
        if (s.name === "ToolSearch") return;
        pasos.push(s.name);
        emitir({ k: "paso", ...s });
      },
      onDelta: (d) => {
        texto += d;
        emitir({ k: "texto", d });
      },
      signal,
    });
    if (r.sdkSessionId) await saveSdkSession(front.session, r.sdkSessionId, "text");
    if (signal.aborted) return;
    if (!texto) {
      if (r.isError) throw new Error(r.finalText || "La sesión se cortó antes de responder.");
      if (r.finalText) emitir({ k: "texto", d: (texto = r.finalText) });
    }
    await ideas.terminar();
    if (!front.frente.privado) reviewTurnInBackground({ userText: m.texto, assistantText: texto, tools: pasos, source: "chat", sourceRef: r.sdkSessionId });
  } finally {
    imagenes.cerrar();
  }
};

const guardar: Guardar = (frente, t, fin) =>
  appendTurn(conversationKey(frente), t.texto, t.respuesta || (t.error ? `No pude responder: ${t.error}` : ""), frenteSession(frente), t.adjuntos, {
    ...(t.imagenes.length ? { adjuntos: t.imagenes } : {}),
    ...(t.proceso.length ? { proceso: recortarProceso(t.proceso) } : {}),
    ...(fin.segundos ? { segundos: fin.segundos } : {}),
    ...(fin.detenido ? { detenido: true } : {}),
  });

export const turnos = crearTurnos({ correr, guardar, archivo: join(DATA_DIR, "cola.json") });
