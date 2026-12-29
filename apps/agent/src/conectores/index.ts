/** Los conectores que Hermes ya usa. La interfaz no conoce ninguno en particular. */
import type { Hono } from "hono";
import { FRENTE_GENERAL } from "@hermes/shared";
import { env } from "../env.js";
import { invalidateCalendarCache } from "../calendar.js";
import { loadFrentes, getFrente } from "../frentes/store.js";
import { HERMES_HOME } from "../home.js";
import { lightsInfo } from "../lights.js";
import { tvAdbConfigured, tvPowerState } from "../tv/adb.js";
import { readProjects } from "../vault/projects.js";
import { googleAuth, PermisoGoogleVencido } from "../google-auth.js";
import { linearEnabled, linearViewer } from "../linear.js";
import { phoneLink } from "../phone/link.js";
import { tekerEnabled } from "../teker/chat.js";
import { probarTekerIa } from "../teker/ia.js";
import { crearApps, escribe } from "./apps.js";
import { CATALOGO } from "./catalogo.js";
import { crearConsentimiento } from "./google-consentimiento.js";
import { permisosDe, responderPermiso } from "./permisos.js";
import { crearRegistro, PermisoRechazado, type Conector } from "./registro.js";
import { conectorDeServidor } from "./servidores.js";
import { probarFal } from "./fal.js";
import { faltaLlave, llaveDe } from "./llaves.js";

const consentimiento = crearConsentimiento({
  clientId: env.GOOGLE_OAUTH_CLIENT_ID,
  puerto: env.GOOGLE_OAUTH_PORT,
  canjear: googleAuth.canjear,
  alTerminar: (error) => {
    if (error) return;
    registro.olvidar("google");
    invalidateCalendarCache();
  },
});

async function probarGoogle(): Promise<string | null> {
  let token: string;
  try {
    token = await googleAuth.accessToken();
  } catch (err) {
    if (err instanceof PermisoGoogleVencido) throw new PermisoRechazado("Google ya no acepta el permiso. Sin él no hay eventos nuevos, correo ni YouTube.");
    throw err;
  }
  const faltan = googleAuth.faltantes();
  if (faltan.length) throw new PermisoRechazado(`Falta permiso para ${faltan.join(", ")}.`);
  const leer = (url: string) => fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8_000) });
  const [cal, correo] = await Promise.all([
    leer(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(env.GOOGLE_CALENDAR_ID)}/events?maxResults=1`),
    leer("https://gmail.googleapis.com/gmail/v1/users/me/profile"),
  ]);
  if (!cal.ok) throw new Error(`El calendario respondió ${cal.status}.`);
  if (!correo.ok) throw new Error(`Gmail respondió ${correo.status}.`);
  return ((await correo.json()) as { emailAddress?: string }).emailAddress ?? null;
}

const CONECTORES: Conector[] = [
  {
    id: "google",
    categoria: "trabajo",
    nombre: "Google",
    resumen: "Calendario, Gmail y YouTube",
    conectar: "google",
    puede: [
      { texto: "Ver tu agenda", escribe: false },
      { texto: "Crear, mover y cancelar eventos", escribe: true },
      { texto: "Leer tu correo", escribe: false },
      { texto: "Ver tu canal de YouTube y sus métricas", escribe: false },
      { texto: "Subir videos a YouTube", escribe: true },
    ],
    falta: () => (googleAuth.configurado() ? null : googleAuth.conCliente() ? "Falta autorizarlo en Google." : "Falta GOOGLE_OAUTH_CLIENT_ID y GOOGLE_OAUTH_CLIENT_SECRET en el .env."),
    probar: probarGoogle,
    autorizando: consentimiento.autorizando,
    error: consentimiento.ultimoError,
  },
  {
    id: "linear",
    categoria: "trabajo",
    nombre: "Linear",
    resumen: "Lee y crea tareas",
    conectar: null,
    puede: [
      { texto: "Leer tareas y proyectos", escribe: false },
      { texto: "Crear y cambiar tareas", escribe: true },
    ],
    falta: () => (linearEnabled() ? null : "Falta LINEAR_API_KEY en el .env."),
    async probar() {
      const r = await linearViewer();
      if (r === "rechazada") throw new PermisoRechazado("Linear ya no acepta la llave. Cambia LINEAR_API_KEY en el .env y reinicia el agente.");
      return r;
    },
  },
  {
    id: "teker-ia",
    categoria: "trabajo",
    nombre: "TeKer IA",
    resumen: "Consulta el asistente",
    conectar: null,
    puede: [{ texto: "Hacerle preguntas al asistente", escribe: false }],
    // Es de un cliente: en una máquina sin la llave no se ofrece.
    falta: () => (tekerEnabled() ? null : "oculto"),
    async probar() {
      if ((await probarTekerIa()) === "rechazada") throw new PermisoRechazado("El servidor ya no acepta la llave. Cambia TEKER_IA_API_KEY en el .env y reinicia el agente.");
      return null;
    },
  },
  {
    id: "telefono",
    categoria: "hermes",
    nombre: "Teléfono",
    resumen: "Avisos, foco y juntas desde Android",
    conectar: null,
    puede: [
      { texto: "Mandarte avisos", escribe: true },
      { texto: "Recibir juntas y avisos del banco", escribe: false },
    ],
    frenoMs: 0, // es estado en memoria: no le cuesta nada a nadie
    async falta() {
      const s = await phoneLink.status();
      return s.connected || "device" in s ? null : "Instala Hermes Phone y conéctalo una vez.";
    },
    async probar() {
      const s = await phoneLink.status();
      if (!s.connected) throw new Error("No está conectado ahora.");
      return s.device?.model ?? null;
    },
  },
];

/** Servicios con llave en el .env: una lectura mínima dice si la aceptan. */
async function probarLlave(nombre: string, url: string, headers: Record<string, string>): Promise<null> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(8_000) });
  if (res.status === 401 || res.status === 403) throw new PermisoRechazado(`${nombre} ya no acepta la llave. Cámbiala en el .env y reinicia el agente.`);
  if (!res.ok) throw new Error(`${nombre} respondió ${res.status}.`);
  return null;
}

CONECTORES.push(
  {
    id: "obsidian",
    categoria: "hermes",
    nombre: "Obsidian",
    resumen: "Tus notas y el estado de cada proyecto",
    conectar: null,
    puede: [
      { texto: "Leer y buscar en tus notas", escribe: false },
      { texto: "Actualizar la nota de un proyecto", escribe: true },
    ],
    falta: () => (env.VAULT_PATH ? null : "Falta VAULT_PATH en el .env."),
    async probar() {
      const n = (await readProjects()).length;
      if (!n) throw new Error("No se encontró ningún proyecto en las notas.");
      return `${n} ${n === 1 ? "proyecto" : "proyectos"}`;
    },
  },
  {
    id: "elevenlabs",
    categoria: "hermes",
    nombre: "ElevenLabs",
    resumen: "La voz de Hermes",
    conectar: null,
    puede: [{ texto: "Hablar y escuchar en las llamadas", escribe: false }],
    falta: () => (env.ELEVENLABS_API_KEY ? null : "Falta ELEVENLABS_API_KEY en el .env."),
    probar: () => probarLlave("ElevenLabs", "https://api.elevenlabs.io/v1/models", { "xi-api-key": env.ELEVENLABS_API_KEY }),
  },
  {
    id: "fal",
    categoria: "hermes",
    nombre: "fal",
    resumen: "Crea y edita imágenes",
    conectar: null,
    puede: [{ texto: "Crear y editar imágenes en la conversación (cada una se paga)", escribe: true }],
    falta: () => faltaLlave("fal"),
    probar: () => probarFal(llaveDe("fal") ?? ""),
  },
  {
    id: "assemblyai",
    categoria: "hermes",
    nombre: "AssemblyAI",
    resumen: "Transcribe tus juntas y el dictado",
    conectar: null,
    puede: [{ texto: "Convertir tu voz en texto", escribe: false }],
    falta: () => (env.ASSEMBLYAI_API_KEY ? null : "Falta ASSEMBLYAI_API_KEY en el .env."),
    probar: () => probarLlave("AssemblyAI", "https://api.assemblyai.com/v2/transcript?limit=1", { Authorization: env.ASSEMBLYAI_API_KEY }),
  },
  {
    id: "luces",
    categoria: "casa",
    nombre: "Luces",
    resumen: "La tira de luces del cuarto",
    conectar: null,
    puede: [{ texto: "Encender, apagar y cambiar el color", escribe: true }],
    falta: () => (process.env.HERMES_LIGHTS_MAC || process.env.HERMES_LIGHTS_HOST ? null : "oculto"),
    async probar() {
      const l = await lightsInfo();
      if (!l) throw new Error("No responden en la red.");
      return l.on ? "Encendidas" : "Apagadas";
    },
  },
  {
    id: "tv",
    categoria: "casa",
    nombre: "TV",
    resumen: "El televisor del cuarto",
    conectar: null,
    puede: [{ texto: "Encender, abrir apps y poner videos", escribe: true }],
    falta: () => (tvAdbConfigured() ? null : "oculto"),
    async probar() {
      const p = await tvPowerState();
      if (p === "unreachable") throw new Error("No responde en la red.");
      return null;
    },
  },
);

export const apps = crearApps({
  catalogo: CATALOGO,
  dir: HERMES_HOME,
  puerto: Number(process.env.HERMES_APPS_OAUTH_PORT) || 8789,
  alConectar: (id) => registro.olvidar(id),
});

const conectoresDeApps: Conector[] = CATALOGO.map((a) => ({
  ...a,
  conectar: "app" as const,
  falta: () => (apps.conectada(a.id) ? null : "Sin conectar."),
  probar: () => apps.probar(a.id),
  autorizando: () => apps.autorizando(a.id),
  error: () => apps.error(a.id),
  agentes: () => apps.agentes(a.id),
  eligeAgentes: true,
  herramientas: () => apps.herramientas(a.id).map((t) => ({ nombre: t.title ?? t.annotations?.title ?? t.name, descripcion: (t.description ?? "").trim().split("\n")[0].slice(0, 240), escribe: escribe(t) })),
}));

const servidores = new Map<string, Conector>();
const registro = crearRegistro(() => [
  ...loadFrentes().flatMap((f) => {
    if (!f.servidor) return [];
    // La configuración se relee en caliente: si cambió, el conector es otro.
    const clave = JSON.stringify([f.id, f.nombre, f.servidor]);
    let c = servidores.get(clave);
    if (!c) servidores.set(clave, (c = conectorDeServidor(f, f.servidor)));
    return [c];
  }),
  ...CONECTORES,
  ...conectoresDeApps,
]);

export function mountConectoresRoutes(app: Hono): void {
  app.get("/conectores", async (c) => c.json({ ok: true, conectores: await registro.ver() }));

  app.get("/conectores/:id", async (c) => {
    const d = await registro.detalle(c.req.param("id"));
    return d ? c.json({ ok: true, ...d }) : c.json({ ok: false, error: "Ese conector no existe." }, 404);
  });

  app.post("/conectores/:id/comprobar", (c) => {
    if (!registro.olvidar(c.req.param("id"))) return c.json({ ok: false, error: "Ese conector no existe." }, 404);
    return c.json({ ok: true });
  });

  /** Empieza la autorización y devuelve la dirección del servicio. `frente` = el agente que la estrena. */
  app.post("/conectores/:id/conectar", async (c) => {
    const id = c.req.param("id");
    const b = (await c.req.json().catch(() => ({}))) as { frente?: unknown };
    try {
      if (id === "google") {
        if (!googleAuth.conCliente()) return c.json({ ok: false, error: "Falta el cliente de Google en el .env." });
        return c.json({ ok: true, url: await consentimiento.iniciar() });
      }
      if (!CATALOGO.some((a) => a.id === id)) return c.json({ ok: false, error: "Ese conector no se conecta desde aquí." }, 404);
      return c.json({ ok: true, url: await apps.iniciar(id, getFrente(typeof b.frente === "string" ? b.frente : "")?.id ?? FRENTE_GENERAL) });
    } catch (err) {
      return c.json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/conectores/:id/desconectar", async (c) => {
    const id = c.req.param("id");
    if (!CATALOGO.some((a) => a.id === id)) return c.json({ ok: false, error: "Ese conector no se desconecta desde aquí." }, 404);
    await apps.desconectar(id);
    registro.olvidar(id);
    return c.json({ ok: true });
  });

  app.post("/conectores/:id/agentes", async (c) => {
    const id = c.req.param("id");
    const b = (await c.req.json().catch(() => ({}))) as { agentes?: unknown };
    if (!CATALOGO.some((a) => a.id === id) || !Array.isArray(b.agentes)) return c.json({ ok: false, error: "No se pudo guardar quién la usa." }, 400);
    apps.elegirAgentes(id, b.agentes.flatMap((x) => (typeof x === "string" ? (getFrente(x)?.id ?? []) : [])));
    return c.json({ ok: true });
  });

  // ── Cambios que esperan el sí del dueño ──────────────────────────────
  app.get("/permisos", (c) => c.json({ ok: true, permisos: permisosDe(c.req.query("frente") ?? "") }));
  app.post("/permisos/:id", async (c) => {
    const b = (await c.req.json().catch(() => ({}))) as { permitir?: unknown };
    if (typeof b.permitir !== "boolean") return c.json({ ok: false, error: "Falta decir si se permite." }, 400);
    return responderPermiso(c.req.param("id"), b.permitir) ? c.json({ ok: true }) : c.json({ ok: false, error: "Ya no estaba esperando." });
  });
}
