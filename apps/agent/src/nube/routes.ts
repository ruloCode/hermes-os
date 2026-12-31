/** Rutas de la nube (`/nube*`): estado del servidor, tareas, pedir y detener. */
import type { Hono } from "hono";
import { errorDeEntrega, errorDePedido, hiloDe, hilosDeNube, tareaAbierta, type NubeVista, type ServidorNube, type TareaNube } from "@hermes/shared";
import { dejar, leer, leerConfig, listar, quitar, type NubeConfig } from "./buzon.js";

const MAX_TAREAS = 30;
/** Varias pestañas preguntan a la vez: una sola lectura para todas. */
const FRESCO_MS = 1500;
const vistas = new Map<string, { etag: string; tarea: TareaNube }>();
let ultima: { at: number; vista: Promise<NubeVista> } | null = null;

const motivo = (e: unknown) =>
  e instanceof Error && /^(La sesión|Azure respondió)/.test(e.message) ? e.message : "No pude hablar con Azure. Revisa la conexión.";

/** El id empieza por la fecha: el orden del nombre es el del tiempo. */
const nuevoId = () => `${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}-${crypto.randomUUID().slice(0, 8)}`;

async function componer(c: NubeConfig): Promise<NubeVista> {
  const [enEspera, guardadas, servidor] = await Promise.all([listar(c, "pedidos/"), listar(c, "tareas/"), leer<ServidorNube>(c, "latido.json")]);
  const leidas = await Promise.all(
    [...enEspera, ...guardadas.slice(-MAX_TAREAS)].map(async ({ nombre, etag }) => {
      const visto = vistas.get(nombre);
      if (visto?.etag === etag) return visto.tarea;
      const tarea = await leer<TareaNube>(c, nombre);
      if (tarea) vistas.set(nombre, { etag, tarea });
      return tarea;
    }),
  );
  // Entre que el servidor toma el pedido y lo borra puede estar en los dos lados: manda la tarea.
  const porId = new Map<string, TareaNube>();
  for (const t of leidas) if (t) porId.set(t.id, t);
  const tareas = [...porId.values()].sort((a, b) => b.id.localeCompare(a.id));
  return { ok: true, configurada: true, servidor, repos: c.repos, tareas, ahora: Date.now() };
}

type Pedida = { ok: true; id: string } | { ok: false; error: string };

export async function pedirTarea(config: NubeConfig, repo: unknown, pedido: unknown, antes?: TareaNube): Promise<Pedida> {
  const error = errorDePedido(repo, pedido, config.repos);
  if (error) return { ok: false, error };
  const tarea: TareaNube = {
    id: nuevoId(),
    repo: repo as string,
    rama: antes ? (antes.rama ?? null) : (config.repos.find((r) => r.repo === repo)?.rama ?? null),
    ...(antes ? { sigue: antes.id, hilo: hiloDe(antes) } : {}),
    pedido: (pedido as string).trim(),
    estado: "en_espera",
    creadaAt: Date.now(),
    pasos: [],
  };
  await dejar(config, `pedidos/${tarea.id}.json`, tarea);
  ultima = null;
  return { ok: true, id: tarea.id };
}

/** Otra vuelta sobre una tarea: sigue siempre desde la última, sin importar cuál de las suyas se nombre. */
export async function seguirTarea(config: NubeConfig, id: unknown, pedido: unknown): Promise<Pedida> {
  const vista = await componer(config);
  const hilo = vista.ok && vista.configurada ? hilosDeNube(vista.tareas).find((h) => h.vueltas.some((t) => t.id === id)) : undefined;
  if (!hilo) return { ok: false, error: "No existe esa tarea." };
  if (tareaAbierta(hilo.ultima)) return { ok: false, error: "Espera a que termine o detenla antes de pedir otra cosa." };
  if (hilo.ultima.pr?.estado === "enviando") return { ok: false, error: "Se está subiendo a GitHub. Espera un momento." };
  return pedirTarea(config, hilo.ultima.repo, pedido, hilo.ultima);
}

export function mountNubeRoutes(app: Hono): void {
  app.get("/nube", async (c) => {
    const config = await leerConfig();
    if (!config) return c.json<NubeVista>({ ok: true, configurada: false });
    if (!ultima || Date.now() - ultima.at > FRESCO_MS) {
      ultima = { at: Date.now(), vista: componer(config).catch((e) => ({ ok: false as const, error: motivo(e) })) };
    }
    return c.json(await ultima.vista);
  });

  app.post("/nube/tareas", async (c) => {
    const config = await leerConfig();
    if (!config) return c.json({ ok: false, error: "Esta máquina no tiene nube configurada." });
    const b = (await c.req.json().catch(() => ({}))) as { repo?: unknown; pedido?: unknown };
    try {
      return c.json(await pedirTarea(config, b.repo, b.pedido));
    } catch (e) {
      return c.json({ ok: false, error: motivo(e) });
    }
  });

  app.post("/nube/tareas/:id/seguir", async (c) => {
    const config = await leerConfig();
    if (!config) return c.json({ ok: false, error: "Esta máquina no tiene nube configurada." });
    const b = (await c.req.json().catch(() => ({}))) as { pedido?: unknown };
    try {
      return c.json(await seguirTarea(config, c.req.param("id"), b.pedido));
    } catch (e) {
      return c.json({ ok: false, error: motivo(e) });
    }
  });

  app.post("/nube/tareas/:id/detener", async (c) => {
    const config = await leerConfig();
    const id = c.req.param("id");
    if (!config || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) return c.json({ ok: false, error: "No existe esa tarea." });
    try {
      // Si nadie la ha tomado basta con retirar el pedido; si ya corre, se le avisa al servidor.
      if (!(await quitar(config, `pedidos/${id}.json`))) await dejar(config, `detener/${id}`, { at: Date.now() });
    } catch (e) {
      return c.json({ ok: false, error: motivo(e) });
    }
    ultima = null;
    return c.json({ ok: true });
  });

  // Solo el dueño, con un clic: ninguna tool de los agentes llega aquí. La rama y el PR los hace el servidor.
  app.post("/nube/tareas/:id/entregar", async (c) => {
    const config = await leerConfig();
    const id = c.req.param("id");
    if (!config || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) return c.json({ ok: false, error: "No existe esa tarea." });
    const b = (await c.req.json().catch(() => ({}))) as { titulo?: unknown; texto?: unknown };
    try {
      const error = errorDeEntrega(await leer<TareaNube>(config, `tareas/${id}.json`), b.titulo, b.texto);
      if (error) return c.json({ ok: false, error });
      await dejar(config, `entregar/${id}`, { titulo: b.titulo, texto: b.texto });
    } catch (e) {
      return c.json({ ok: false, error: motivo(e) });
    }
    ultima = null;
    return c.json({ ok: true });
  });
}
