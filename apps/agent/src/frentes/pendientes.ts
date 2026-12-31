/**
 * Lista de pendientes de un agente (`pendientes: true` en frentes.json): la ven
 * el dueño, arriba de la conversación y en la barra, y el agente, en cada turno.
 * Lo que vence hoy o mañana sale una vez al día en el resumen del teléfono.
 */
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import type { Hono } from "hono";
import { z } from "zod";
import { abiertos, aprieta, cuandoToca, fechaValida, horaValida, type CambioPendiente, type Frente, type Pendiente } from "@hermes/shared";
import { localDate } from "../day/plan.js";
import { env } from "../env.js";
import { carpetaPrivada } from "./privado.js";
import { HERMES_DIR, getFrente, loadFrentes, readJson, writeJson } from "./store.js";

export const PENDIENTES_TOOL = "mcp__pendientes__pendientes";
const HECHOS_GUARDADOS = 200;

export const hoyLocal = () => localDate(new Date(), env.SCHEDULED_TZ);
const archivo = (f: Frente) => (f.privado ? join(carpetaPrivada(f.id), "pendientes.json") : join(HERMES_DIR, "frentes-pendientes", `${f.id}.json`));

export const listar = (f: Frente) => readJson<Pendiente[]>(archivo(f), []);

/** Aplica un cambio; lo que no se entiende se rechaza con su motivo, no se ignora. */
export function aplicar(p: Pendiente, c: CambioPendiente): Pendiente {
  const n = { ...p };
  if (c.texto !== undefined) {
    n.texto = String(c.texto ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
    if (!n.texto) throw new Error("Falta decir qué hay que hacer.");
  }
  if (c.fecha !== undefined) {
    if (c.fecha === null || c.fecha === "") {
      delete n.fecha;
      delete n.hora;
    } else if (fechaValida(c.fecha)) n.fecha = c.fecha;
    else throw new Error("La fecha va como AAAA-MM-DD.");
  }
  if (c.hora !== undefined) {
    if (c.hora === null || c.hora === "") delete n.hora;
    else if (!horaValida(c.hora)) throw new Error("La hora va como HH:MM, de 00:00 a 23:59.");
    else if (!n.fecha) throw new Error("Una hora necesita su fecha.");
    else n.hora = c.hora;
  }
  if (c.nota !== undefined) {
    const nota = String(c.nota ?? "").trim().slice(0, 600);
    if (nota) n.nota = nota;
    else delete n.nota;
  }
  if (c.hecho === true) n.hecho ??= new Date().toISOString();
  else if (c.hecho === false) delete n.hecho;
  return n;
}

let fila: Promise<unknown> = Promise.resolve();
/** Todo cambio pasa por aquí: el dueño y el agente escriben a la vez. */
function editar<T>(f: Frente, fn: (l: Pendiente[]) => { lista: Pendiente[]; sale: T }): Promise<T> {
  const r = fila.then(async () => {
    const { lista, sale } = fn(await listar(f));
    const hechos = lista.filter((p) => p.hecho).slice(-HECHOS_GUARDADOS);
    if (f.privado) await mkdir(carpetaPrivada(f.id), { recursive: true, mode: 0o700 });
    await writeJson(archivo(f), [...lista.filter((p) => !p.hecho), ...hechos]);
    return sale;
  });
  fila = r.catch(() => undefined);
  return r;
}

export const agregar = (f: Frente, c: CambioPendiente) =>
  editar(f, (l) => {
    const p = aplicar({ id: randomUUID().slice(0, 8), texto: "", creado: new Date().toISOString() }, { ...c, texto: c.texto ?? "" });
    return { lista: [...l, p], sale: p };
  });

export const cambiar = (f: Frente, id: string, c: CambioPendiente) =>
  editar<Pendiente | null>(f, (l) => {
    const antes = l.find((p) => p.id === id);
    if (!antes) return { lista: l, sale: null };
    const p = aplicar(antes, c);
    return { lista: l.map((x) => (x.id === id ? p : x)), sale: p };
  });

export const quitar = (f: Frente, id: string) => editar(f, (l) => ({ lista: l.filter((p) => p.id !== id), sale: l.some((p) => p.id === id) }));

/** Para la barra: cuántos hay, cuántos aprietan y cuál sigue. */
export async function resumenPendientes(f: Frente): Promise<{ abiertos: number; aprietan: number; sigue: string | null } | undefined> {
  if (!f.pendientes) return undefined;
  const hoy = hoyLocal();
  const l = abiertos(await listar(f));
  return { abiertos: l.length, aprietan: l.filter((p) => aprieta(p, hoy)).length, sigue: l[0] ? (l[0].fecha ? `${cuandoToca(l[0], hoy)}: ${l[0].texto}` : l[0].texto) : null };
}

const linea = (p: Pendiente, hoy: string) => `- [${p.id}] ${p.texto} (${cuandoToca(p, hoy)}${p.fecha ? `, ${p.fecha}` : ""})${p.nota ? `. ${p.nota}` : ""}`;

/** Lo que el agente sabe de la lista en cada turno. */
export async function notaPendientes(f: Frente): Promise<string> {
  const hoy = hoyLocal();
  const l = abiertos(await listar(f));
  return `[Pendientes que el dueño tiene a la vista, arriba de esta conversación. Hoy es ${hoy}. Se le olvidan las cosas: cuando algo quede por hacer (cita, llamada, papel, control), anótalo tú con ${PENDIENTES_TOOL} y dilo en una línea; márcalo hecho cuando te diga que lo hizo. No inventes fechas: si no la sabes, va sin fecha y se la preguntas. No repitas lo que ya está.\n${l.map((p) => linea(p, hoy)).join("\n") || "No hay ninguno."}]`;
}

export function pendientesMcp(f: Frente) {
  return createSdkMcpServer({
    name: "pendientes",
    version: "1.0.0",
    tools: [
      tool(
        "pendientes",
        "La lista de pendientes que el dueño ve en pantalla. anotar: agrega uno (texto y, si se sabe, fecha y hora). cambiar, hecho y quitar: piden el id. ver: la lista de ahora.",
        {
          accion: z.enum(["ver", "anotar", "cambiar", "hecho", "quitar"]),
          id: z.string().optional(),
          texto: z.string().optional().describe("Qué hay que hacer, corto y empezando por el verbo"),
          fecha: z.string().optional().describe("AAAA-MM-DD; vacío la borra"),
          hora: z.string().optional().describe("HH:MM en 24 horas; vacío la borra"),
          nota: z.string().optional().describe("Lo que hay que tener a mano: dirección, teléfono, número de orden"),
        },
        async ({ accion, id, ...c }) => {
          const di = (text: string) => ({ content: [{ type: "text" as const, text }] });
          const hoy = hoyLocal();
          try {
            if (accion === "ver") return di(abiertos(await listar(f)).map((p) => linea(p, hoy)).join("\n") || "No hay ninguno.");
            if (accion === "anotar") return di(`Anotado:\n${linea(await agregar(f, c), hoy)}`);
            if (!id) return di("Falta el id del pendiente.");
            if (accion === "quitar") return di((await quitar(f, id)) ? "Quitado." : "Ese id no existe.");
            const p = await cambiar(f, id, accion === "hecho" ? { hecho: true } : c);
            return di(p ? `${accion === "hecho" ? "Hecho" : "Cambiado"}:\n${linea(p, hoy)}` : "Ese id no existe.");
          } catch (err) {
            return di(`No se guardó: ${err instanceof Error ? err.message : String(err)}`);
          }
        },
      ),
    ],
  });
}

export function mountPendientesRoutes(app: Hono): void {
  const de = (id: string) => {
    const f = getFrente(id);
    return f?.pendientes ? f : undefined;
  };
  const NO = { error: "Ese agente no lleva pendientes." };
  app.get("/frentes/:id/pendientes", async (c) => {
    const f = de(c.req.param("id"));
    return f ? c.json({ hoy: hoyLocal(), lista: await listar(f) }) : c.json(NO, 404);
  });
  app.post("/frentes/:id/pendientes", async (c) => {
    const f = de(c.req.param("id"));
    if (!f) return c.json(NO, 404);
    try {
      return c.json(await agregar(f, ((await c.req.json().catch(() => null)) ?? {}) as CambioPendiente));
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });
  app.patch("/frentes/:id/pendientes/:pid", async (c) => {
    const f = de(c.req.param("id"));
    if (!f) return c.json(NO, 404);
    try {
      const p = await cambiar(f, c.req.param("pid"), ((await c.req.json().catch(() => null)) ?? {}) as CambioPendiente);
      return p ? c.json(p) : c.json({ error: "Ese pendiente ya no está." }, 404);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });
}

/** Una vez al día por agente; sin nada que apriete no dice nada. */
export async function avisarPendientes(mandar: (n: { title: string; body: string }) => Promise<unknown>): Promise<number> {
  const marcas = join(HERMES_DIR, "frentes-pendientes", "avisos.json");
  const hoy = hoyLocal();
  const dados = await readJson<Record<string, string>>(marcas, {});
  let n = 0;
  for (const f of loadFrentes().filter((x) => x.pendientes && dados[x.id] !== hoy)) {
    const l = abiertos(await listar(f)).filter((p) => aprieta(p, hoy));
    if (!l.length) continue;
    await mandar({ title: `${f.nombre}: ${l.length === 1 ? "un pendiente" : `${l.length} pendientes`}`, body: f.candado ? "Ábrelo con tu huella para verlos." : l.map((p) => `- ${cuandoToca(p, hoy)}: ${p.texto}`).join("\n") });
    dados[f.id] = hoy;
    await writeJson(marcas, dados);
    n += 1;
  }
  return n;
}
