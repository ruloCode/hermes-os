/** Enviar a un agente, su cola y el avance en vivo de todos. */
import type { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { chatModel } from "../agent/models.js";
import { AdjuntoInvalido, adjuntosDelTurno } from "./adjuntos.js";
import { origenDe } from "../finance/guard.js";
import { finanzasCerradas, tapado, taparEstado, taparEvento } from "./candado.js";
import { turnos } from "./correr.js";
import { getFrente } from "./store.js";

const ID = /^[\w-]{8,64}$/;

export function mountTurnosRoutes(app: Hono): void {
  app.get("/frentes/turnos/eventos", (c) =>
    streamSSE(c, async (stream) => {
      // Una escritura a la vez, en orden; la foto sale antes que cualquier evento.
      let fila: Promise<unknown> = Promise.resolve();
      const mandar = (data: unknown) => (fila = fila.then(() => stream.writeSSE({ data: JSON.stringify(data) })).catch(() => undefined));
      // Se mira en cada evento: el pase puede vencer con la conexión abierta.
      const cerrado = (id: string) => tapado(c, getFrente(id));
      void mandar({ todos: Object.fromEntries(Object.entries(turnos.estados()).map(([id, e]) => [id, cerrado(id) ? taparEstado(e) : e])) });
      const callar = turnos.oir((frente, ev) => {
        const sale = cerrado(frente) ? taparEvento(ev) : ev;
        if (sale) void mandar({ frente, ev: sale });
      });
      const latido = setInterval(() => void mandar({ latido: true }), 20_000);
      await new Promise<void>((listo) => stream.onAbort(listo));
      clearInterval(latido);
      callar();
    }),
  );

  app.post("/frentes/:id/mensajes", async (c) => {
    const f = getFrente(c.req.param("id"));
    if (!f) return c.json({ ok: false, error: "Ese agente no existe." }, 404);
    const b = (await c.req.json().catch(() => ({}))) as { id?: unknown; texto?: unknown; adjuntos?: unknown; modelo?: unknown };
    const texto = typeof b.texto === "string" ? b.texto.trim() : "";
    if (typeof b.id !== "string" || !ID.test(b.id)) return c.json({ ok: false, error: "Falta el identificador del mensaje." }, 400);
    try {
      const adj = await adjuntosDelTurno(f.id, b.adjuntos);
      if (!texto && !adj) return c.json({ ok: false, error: "El mensaje está vacío." }, 400);
      const modelo = chatModel(b.modelo);
      const desde = origenDe((h) => c.req.header(h), finanzasCerradas(c));
      const error = turnos.enviar(f.id, { id: b.id, texto, adjuntos: adj?.adjuntos ?? [], ts: new Date().toISOString(), ...(modelo ? { modelo } : {}), ...(desde ? { desde } : {}) });
      return c.json(error ? { ok: false, error } : { ok: true });
    } catch (err) {
      if (!(err instanceof AdjuntoInvalido)) throw err;
      return c.json({ ok: false, error: err.message });
    }
  });

  const accion = (ruta: string, hacer: (frente: string, mid: string) => boolean) =>
    app.post(ruta, (c) => {
      const f = getFrente(c.req.param("id") ?? "");
      return c.json({ ok: !!f && hacer(f.id, c.req.param("mid") ?? "") });
    });
  accion("/frentes/:id/turno/detener", (f) => turnos.detener(f));
  accion("/frentes/:id/turno/reintentar", (f) => turnos.reintentar(f));
  accion("/frentes/:id/cola/seguir", (f) => turnos.seguir(f));
  accion("/frentes/:id/cola/:mid/ya", (f, mid) => turnos.adelantar(f, mid));

  app.delete("/frentes/:id/cola/:mid", (c) => {
    const f = getFrente(c.req.param("id"));
    const mensaje = f && turnos.quitar(f.id, c.req.param("mid"));
    return c.json(mensaje ? { ok: true, mensaje } : { ok: false, error: "Ese mensaje ya no estaba en cola." });
  });
}
