/** Preguntarle a una junta: en vivo (la respuesta llega por su WS) o sobre su acta (NDJSON). */
import type { Context, Hono } from "hono";
import { stream } from "hono/streaming";
import type { JuntaChatEvent } from "@hermes/shared";
import { actaChatBusy, askActa, stopActaChat } from "./acta-chat.js";
import { readJuntaChat } from "./chat-store.js";
import { askLiveChat, stopLiveChat } from "./live.js";
import { getMeeting } from "./store.js";

async function question(c: Context): Promise<{ text: string; quote?: string }> {
  const b = (await c.req.json().catch(() => ({}))) as { text?: unknown; quote?: unknown };
  return { text: typeof b.text === "string" ? b.text : "", quote: typeof b.quote === "string" ? b.quote : undefined };
}

export function mountJuntaChatRoutes(app: Hono): void {
  // Las de en vivo van primero: "live" no es un proyecto.
  app.post("/meetings/live/:id/chat", async (c) => {
    const { text, quote } = await question(c);
    if (!text.trim()) return c.json({ error: "La pregunta está vacía." }, 400);
    const r = askLiveChat(c.req.param("id"), text, quote);
    if (!r) return c.json({ error: "Esa junta ya no está en vivo." }, 404);
    return r.ok ? c.json(r) : c.json({ error: r.error }, 409);
  });
  app.post("/meetings/live/:id/chat/stop", (c) => c.json({ ok: stopLiveChat(c.req.param("id")) }));

  app.get("/meetings/:project/:id/chat", async (c) => {
    const id = c.req.param("id");
    return c.json({ messages: await readJuntaChat(id), busy: actaChatBusy(id) });
  });
  app.post("/meetings/:project/:id/chat/stop", (c) => c.json({ ok: stopActaChat(c.req.param("id")) }));
  app.post("/meetings/:project/:id/chat", async (c) => {
    const project = c.req.param("project");
    // El id canónico: el mismo con el que se guarda.
    const id = (await getMeeting(project, c.req.param("id")))?.id;
    if (!id) return c.json({ error: "No encuentro esa junta." }, 404);
    const { text, quote } = await question(c);
    if (!text.trim()) return c.json({ error: "La pregunta está vacía." }, 400);
    if (actaChatBusy(id)) return c.json({ error: "Espera a que conteste lo anterior." }, 409);
    c.header("Content-Type", "application/x-ndjson; charset=utf-8");
    return stream(c, async (s) => {
      let out: Promise<unknown> = Promise.resolve();
      const send = (ev: JuntaChatEvent | { type: "error"; error: string }) =>
        void (out = out.then(() => s.write(`${JSON.stringify(ev)}\n`)).catch(() => undefined));
      try {
        await askActa(project, id, text, quote, send);
      } catch (err) {
        send({ type: "error", error: err instanceof Error ? err.message : "No pude contestar." });
      }
      await out;
    });
  });
}
