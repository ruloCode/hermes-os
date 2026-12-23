/** Los conectores que Hermes ya usa. La interfaz no conoce ninguno en particular. */
import type { Hono } from "hono";
import { env } from "../env.js";
import { invalidateCalendarCache } from "../calendar.js";
import { googleAuth, PermisoGoogleVencido } from "../google-auth.js";
import { linearEnabled, linearViewer } from "../linear.js";
import { phoneLink } from "../phone/link.js";
import { tekerEnabled } from "../teker/chat.js";
import { probarTekerIa } from "../teker/ia.js";
import { crearConsentimiento } from "./google-consentimiento.js";
import { crearRegistro, PermisoRechazado, type Conector } from "./registro.js";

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
  },
  {
    id: "linear",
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

const registro = crearRegistro(CONECTORES);

export function mountConectoresRoutes(app: Hono): void {
  app.get("/conectores", async (c) => c.json({ ok: true, conectores: await registro.ver(), errorGoogle: consentimiento.ultimoError() }));

  app.post("/conectores/:id/comprobar", (c) => {
    if (!registro.olvidar(c.req.param("id"))) return c.json({ ok: false, error: "Ese conector no existe." }, 404);
    return c.json({ ok: true });
  });

  app.post("/conectores/google/autorizar", async (c) => {
    if (!googleAuth.conCliente()) return c.json({ ok: false, error: "Falta el cliente de Google en el .env." });
    try {
      return c.json({ ok: true, url: await consentimiento.iniciar() });
    } catch (err) {
      return c.json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });
}
