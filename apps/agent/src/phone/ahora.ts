/** Lo que arma la pantalla «Ahora» del teléfono, con sus rutas y su job. Se monta desde v6.ts. */
import type { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { FRENTE_GENERAL } from "@hermes/shared";
import { getUpcomingCalendar } from "../calendar.js";
import { apps } from "../conectores/index.js";
import { aPermiso, decisiones, motivo, type Decision } from "../conectores/decisiones.js";
import { permisosVivos, responderPermiso } from "../conectores/permisos.js";
import { addDayTask } from "../day/index.js";
import { localDate } from "../day/plan.js";
import { env } from "../env.js";
import { turnos } from "../frentes/correr.js";
import { postToFrente } from "../frentes/conversation.js";
import { finishDictation } from "../frentes/dictation.js";
import { archivarNota, quitarNota } from "../frentes/nota-archivo.js";
import { NOTAS_PATH, crearNotas, proponerLugar, type Nota } from "../frentes/notas.js";
import { avisarPendientes } from "../frentes/pendientes.js";
import { getFrente, loadFrentes, readJson, writeJson } from "../frentes/store.js";
import { registerJob } from "../jobs.js";
import { listLiveMeetings } from "../meetings/live.js";
import { setTaskStatus } from "../tasks/store.js";
import { parseDue } from "../agenda/plan.js";
import { phoneLink } from "./link.js";
import { AJUSTES_DEFECTO, AJUSTES_PATH, ESTADO_VACIO, RESUMEN_PATH, crearResumen, mezclarAjustes, proximoResumen, type EstadoResumen } from "./resumen.js";

motivo.de = (f) => turnos.estados()[f]?.turno?.texto.trim().slice(0, 240) || undefined;

const TZ = env.SCHEDULED_TZ;
const hoy = () => localDate(new Date(), TZ);
const ID = /^[\w-]{8,64}$/;

const ajustes = async () => mezclarAjustes(AJUSTES_DEFECTO, await readJson<unknown>(AJUSTES_PATH, {}));

/** Los eventos cambian poco: cada minuto se mira la copia, no Google. */
let copia: { at: number; eventos: { title: string; start: string; end?: string; allDay?: boolean }[] } | null = null;
async function eventos() {
  if (!copia || Date.now() - copia.at > 4 * 60_000) {
    const cal = await getUpcomingCalendar(2, 20).catch(() => null);
    if (cal) copia = { at: Date.now(), eventos: cal.events.map((e) => ({ title: e.title, start: e.start, end: e.end ?? undefined, allDay: e.allDay })) };
  }
  return copia?.eventos ?? [];
}

const cuando = (n: Nota) => (n.fecha ? ` para el ${new Intl.DateTimeFormat("es-CO", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${n.fecha}T12:00:00Z`))}${n.momento ? `, ${n.momento}` : ""}` : "");

export const notas = crearNotas({
  archivo: NOTAS_PATH,
  escribir: async (audio) => (await finishDictation(getFrente(FRENTE_GENERAL)!, { audio })).texto,
  ubicar: (texto) => proponerLugar(texto, loadFrentes(), hoy(), new Intl.DateTimeFormat("es-CO", { timeZone: TZ, weekday: "long" }).format(new Date())),
  pendiente: async (n) => (await addDayTask(n.texto.replace(/\s+/g, " ").slice(0, 140), n.fecha))?.id ?? null,
  quitarPendiente: async (id) => void (await setTaskStatus(id, "dismissed")),
  ...(env.VAULT_PATH
    ? { archivar: async (n: { id: string; texto: string; creada: string }) => void (await archivarNota(env.VAULT_PATH, TZ, n)), quitarArchivo: (id: string) => quitarNota(env.VAULT_PATH, id) }
    : {}),
  contar: (n) => postToFrente(n.frente, `Anotaste${cuando(n)}: «${n.texto}». No he empezado nada; dime si quieres que lo haga.`),
});

export const resumen = crearResumen({
  leerAjustes: ajustes,
  leer: () => readJson<EstadoResumen>(RESUMEN_PATH, ESTADO_VACIO),
  guardar: (e) => writeJson(RESUMEN_PATH, e),
  ahora: () => new Date(),
  tz: TZ,
  enJunta: () => listLiveMeetings().some((m) => m.status === "connecting" || m.status === "live"),
  decisiones: () => decisiones.pendientes().length,
  sinFecha: async () => (await notas.sinFecha()).map((n) => n.texto.slice(0, 160)),
  eventos,
  mandar: (n) => phoneLink.notify(n),
});

/** Ejecuta la petición guardada, si ese bot todavía puede usar esa app. */
async function ejecutar(d: Decision): Promise<{ ok: boolean; detalle: string }> {
  if (!apps.de(d.frente).some((a) => a.id === d.appId)) return { ok: false, detalle: `${getFrente(d.frente)?.nombre ?? "Ese bot"} ya no puede usar ${d.app}. No se hizo nada.` };
  const r = await apps.llamar(d.appId, d.herramienta, d.args);
  if (!r.isError) return { ok: true, detalle: `Listo en ${d.app}.` };
  const t = r.content.flatMap((c) => (c.type === "text" ? [c.text] : [])).join(" ").slice(0, 300);
  return { ok: false, detalle: `${d.app} no lo aceptó${t ? `: ${t}` : "."}` };
}

export function mountAhoraRoutes(app: Hono): void {
  app.get("/phone/ahora", async (c) => {
    const a = await ajustes();
    const vivos = permisosVivos().map((p) => ({ ...p, vivo: true, porque: motivo.de(p.frente) }));
    const guardadas = decisiones.pendientes().map((d) => ({ ...aPermiso(d), vivo: false, porque: d.porque }));
    return c.json({
      eventos: (await eventos()).filter((e) => !e.allDay && Date.parse(e.end ?? e.start) > Date.now()).slice(0, 6),
      decisiones: [...vivos, ...guardadas].map((p) => ({ ...p, quien: getFrente(p.frente)?.nombre ?? p.frente })),
      resumen: proximoResumen(a, new Date(), TZ),
      avisos: a,
    });
  });

  app.get("/phone/avisos", async (c) => c.json(await ajustes()));
  app.put("/phone/avisos", async (c) => {
    const a = mezclarAjustes(await ajustes(), await c.req.json().catch(() => ({})));
    await writeJson(AJUSTES_PATH, a);
    return c.json(a);
  });

  app.post("/decisiones/:id", async (c) => {
    const id = c.req.param("id");
    const b = (await c.req.json().catch(() => ({}))) as { permitir?: unknown };
    if (typeof b.permitir !== "boolean") return c.json({ ok: false, error: "Falta decir si se permite." }, 400);
    if (responderPermiso(id, b.permitir)) return c.json({ ok: true, estado: b.permitir ? "ejecutando" : "negada", detalle: b.permitir ? "El bot sigue con eso." : "No se hizo nada." });
    const esperaba = decisiones.ver(id)?.estado === "espera";
    const r = await decisiones.decidir(id, b.permitir, ejecutar);
    if (!r) return c.json({ ok: false, estado: "caducada", detalle: "Ya no estaba esperando. No se hizo nada." });
    const d = decisiones.ver(id)!;
    if (esperaba && r.estado !== "caducada") void postToFrente(d.frente, r.estado === "negada" ? `No permitiste «${d.titulo}» en ${d.app}. No se hizo nada.` : `Permitiste «${d.titulo}» en ${d.app}. ${r.detalle}`);
    return c.json(r);
  });

  app.get("/notas", async (c) => c.json({ notas: (await notas.listar()).slice(-50).reverse() }));
  app.post("/notas", bodyLimit({ maxSize: 40 * 1024 * 1024 }), async (c) => {
    const b = await c.req.parseBody();
    const s = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : undefined);
    const id = s("id") ?? "";
    if (!ID.test(id)) return c.json({ ok: false, error: "Falta el identificador de la nota." }, 400);
    try {
      return c.json({ ok: true, nota: await notas.crear({ id, texto: s("texto"), creada: s("creada"), ...(b.audio instanceof File ? { audio: b.audio } : {}) }) });
    } catch (err) {
      return c.json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });
  app.patch("/notas/:id", async (c) => {
    const b = (await c.req.json().catch(() => ({}))) as { texto?: unknown; frente?: unknown; fecha?: unknown };
    const n = await notas.editar(c.req.param("id"), {
      ...(typeof b.texto === "string" && b.texto.trim() ? { texto: b.texto.trim().slice(0, 4000) } : {}),
      ...(typeof b.frente === "string" && getFrente(b.frente) ? { frente: getFrente(b.frente)!.id } : {}),
      ...(b.fecha === null ? { fecha: null } : parseDue(b.fecha) ? { fecha: parseDue(b.fecha) } : {}),
    });
    return n ? c.json({ ok: true, nota: n }) : c.json({ ok: false, error: "Esa nota ya no está." }, 404);
  });
  app.delete("/notas/:id", async (c) => c.json({ ok: await notas.borrar(c.req.param("id")) }));
}

export function registerAhoraJobs(): void {
  registerJob("notas-rapidas", 60_000, () => notas.asentar(), (n) => (n ? `${n} a la agenda` : null));
  if (process.env.HERMES_JOBS === "off") return;
  phoneLink.aplazarCon((n) => resumen.aplazar(n));
  registerJob("pendientes-de-agentes", 10 * 60_000, () => avisarPendientes((n) => phoneLink.notify({ ...n, source: "agent" })), (n) => (n ? `${n} al resumen` : null));
  registerJob("phone-resumen", 60_000, () => resumen.vuelta(), (r) => r);
}
