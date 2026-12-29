/**
 * El chat de cada junta: `~/.hermes-os/meetings/chat/<id del acta>.json`.
 *
 * Fuera del acta a propósito: el .md se comparte y se descarga, y lo que el
 * dueño pregunta por su lado es suyo. La llave es solo el id del acta (mover
 * una junta de proyecto conserva el id, y con él su chat).
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { JuntaChatMessage } from "@hermes/shared";

/** Se resuelve en cada llamada: los tests apuntan HERMES_HOME a una carpeta temporal. */
const chatDir = () => join(process.env.HERMES_HOME || join(homedir(), ".hermes-os"), "meetings", "chat");

const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, "");

/** Lo que quedó «escribiendo» al apagarse no va a terminar: se marca detenido. */
export function settled(messages: JuntaChatMessage[]): JuntaChatMessage[] {
  return messages.map((m) => (m.status === "writing" ? { ...m, status: "stopped" as const } : m));
}

export async function readJuntaChat(meetingId: string): Promise<JuntaChatMessage[]> {
  const id = safeId(meetingId);
  if (!id) return [];
  try {
    const data = JSON.parse(await readFile(join(chatDir(), `${id}.json`), "utf8")) as { messages?: unknown };
    return Array.isArray(data.messages) ? (data.messages as JuntaChatMessage[]) : [];
  } catch {
    return []; // nunca se preguntó nada
  }
}

export async function writeJuntaChat(meetingId: string, messages: JuntaChatMessage[]): Promise<void> {
  const id = safeId(meetingId);
  if (!id || !messages.length) return;
  await mkdir(chatDir(), { recursive: true });
  const path = join(chatDir(), `${id}.json`);
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify({ version: 1, messages: settled(messages) }, null, 2)}\n`, "utf8");
  await rename(tmp, path);
}
