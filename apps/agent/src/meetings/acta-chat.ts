/**
 * El mismo chat, sobre una junta que ya terminó: sigue la conversación que se
 * tuvo en vivo o empieza una. Cada pregunta es una llamada; el acta y la
 * transcripción van en el system prompt para que la siguiente salga de caché.
 */
import { randomUUID } from "node:crypto";
import {
  applyJuntaChat,
  JUNTA_CHAT_MAX_CHARS,
  JUNTA_QUOTE_MAX_CHARS,
  type JuntaChatEvent,
  type JuntaChatMessage,
  type Meeting,
} from "@hermes/shared";
import { trackedQuery } from "../agent/tracked-query.js";
import { env } from "../env.js";
import { knowledgeToText, searchKnowledge } from "../knowledge.js";
import { readJuntaChat, writeJuntaChat } from "./chat-store.js";
import { buildChatPrompt, historyText, isLimitReply, limitText, questionBlock } from "./live-chat.js";
import { loadMeetingContext, meetingContextBlocks, outcomesLines } from "./meeting-context.js";
import { getMeeting } from "./store.js";

const TIMEOUT_MS = 120_000;
/** El mismo tope del análisis del acta (ingest.ts). */
const MAX_TRANSCRIPT_CHARS = 360_000;

/** Lo que se está contestando, por acta. */
const running = new Map<string, { stopped: boolean; interrupt: () => void }>();

export const actaChatBusy = (meetingId: string): boolean => running.has(meetingId);

export function stopActaChat(meetingId: string): boolean {
  const r = running.get(meetingId);
  if (!r) return false;
  r.stopped = true;
  r.interrupt();
  return true;
}

function actaBlocks(m: Meeting): string[] {
  const cut = m.transcript.length > MAX_TRANSCRIPT_CHARS;
  return [
    `## El acta de esta junta\n${m.title} (${m.fecha.slice(0, 10)})\n\n${m.summary}\n${outcomesLines(m.outcomes)}\nAccionables: ${m.actionables.map((a) => a.title).join("; ") || "ninguno"}`,
    `## La transcripción${cut ? " (solo el principio: es muy larga; si preguntan por el final, dilo)" : ""}\n"""\n${m.transcript.slice(0, MAX_TRANSCRIPT_CHARS)}\n"""`,
  ];
}

/**
 * Contesta y guarda. Los eventos van a `emit`; si la ventana se cierra a la
 * mitad, la respuesta termina igual y queda guardada.
 * Lanza Error con el motivo si no se puede ni empezar.
 */
export async function askActa(
  slug: string,
  meetingId: string,
  rawText: string,
  rawQuote: string | undefined,
  emit: (ev: JuntaChatEvent) => void,
): Promise<void> {
  const text = rawText.trim();
  if (!text) throw new Error("La pregunta está vacía.");
  if (text.length > JUNTA_CHAT_MAX_CHARS) throw new Error("La pregunta es demasiado larga.");
  if (running.has(meetingId)) throw new Error("Espera a que conteste lo anterior.");
  const run = { stopped: false, interrupt: () => {} };
  running.set(meetingId, run); // antes del primer await: dos preguntas a la vez no se cuelan
  try {
    const meeting = await getMeeting(slug, meetingId);
    if (!meeting) throw new Error("No encuentro esa junta.");
    const before = await readJuntaChat(meetingId);
    let list = before;
    const push = (ev: JuntaChatEvent) => {
      list = applyJuntaChat(list, ev);
      emit(ev);
    };
    const at = new Date().toISOString();
    const quote = rawQuote?.trim().slice(0, JUNTA_QUOTE_MAX_CHARS);
    const question: JuntaChatMessage = { id: randomUUID(), role: "user", text, at, ...(quote ? { quote } : {}) };
    const answer: JuntaChatMessage = { id: randomUUID(), role: "hermes", text: "", at, status: "writing" };
    push({ type: "chat_message", message: question });
    push({ type: "chat_message", message: answer });
    await writeJuntaChat(meetingId, list);

    let said = "";
    let final = "";
    let failed = false;
    try {
      const [context, hits] = await Promise.all([
        loadMeetingContext(meeting.project_slug),
        Promise.race([
          searchKnowledge(text, { project: meeting.project_slug, limit: 4 }).catch(() => []),
          new Promise<[]>((r) => setTimeout(() => r([]), 1_500).unref()),
        ]),
      ]);
      if (!run.stopped) {
        const q = trackedQuery(
          "meetings.chat",
          {
            prompt: [
              before.length ? `Lo que ya hablaron en este chat:\n${historyText(before)}` : "",
              hits.length ? `De la memoria de Hermes, por si sirve:\n${knowledgeToText(hits)}` : "",
              questionBlock(question),
            ]
              .filter(Boolean)
              .join("\n\n"),
            options: {
              cwd: env.VAULT_PATH || process.cwd(),
              systemPrompt: buildChatPrompt({
                slug: meeting.project_slug,
                name: context.name,
                contextBlocks: [...meetingContextBlocks(context), ...actaBlocks(meeting)],
                live: false,
              }),
              includePartialMessages: true,
              maxTurns: 1,
              settingSources: [],
              tools: [],
              permissionMode: "default",
            },
          },
          { project: meeting.project_slug, ref: meetingId },
        );
        run.interrupt = () => void q.interrupt().catch(() => undefined);
        const timer = setTimeout(() => ((failed = true), run.interrupt()), TIMEOUT_MS);
        try {
          for await (const msg of q) {
            if (msg.type === "stream_event") {
              const ev = msg.event as { type?: string; delta?: { type?: string; text?: string } };
              if (run.stopped || ev.type !== "content_block_delta" || ev.delta?.type !== "text_delta" || !ev.delta.text) continue;
              said += ev.delta.text;
              push({ type: "chat_delta", id: answer.id, text: ev.delta.text });
            } else if (msg.type === "result") {
              if (msg.subtype === "success") final = msg.result.trim();
              else if (!run.stopped) failed = true;
            }
          }
        } finally {
          clearTimeout(timer);
        }
      }
    } catch (err) {
      if (!run.stopped) {
        failed = true;
        console.error("[junta-chat] acta:", String(err).slice(0, 200));
      }
    }
    const { status: _writing, ...base } = answer;
    const limit = !run.stopped && isLimitReply(final);
    const message: JuntaChatMessage = run.stopped
      ? { ...base, text: said, status: "stopped" }
      : limit
        ? { ...base, text: limitText(final).replace(" La junta se sigue transcribiendo.", ""), status: "error" }
        : failed || !(final || said)
          ? { ...base, text: said || "No pude contestar. Intenta de nuevo.", status: "error" }
          : { ...base, text: final || said };
    push({ type: "chat_message", message });
    await writeJuntaChat(meetingId, list);
  } finally {
    running.delete(meetingId);
  }
}
