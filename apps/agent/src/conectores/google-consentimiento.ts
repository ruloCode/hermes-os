/**
 * Autorizar un servicio en el navegador (Google y las apps de apps.ts). El
 * redirect registrado es http://localhost:<puerto><ruta>, así que hay que hacerlo en la misma
 * máquina que corre el agente. El servidor vive solo mientras se espera la
 * respuesta (5 min) y solo escucha en loopback. `state` descarta cualquier
 * callback que no salió de aquí.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type Server } from "node:http";
import { GOOGLE_SCOPES } from "../google-auth.js";

const ESPERA_MS = 5 * 60_000;

export function crearConsentimiento(o: {
  clientId: string;
  puerto: number;
  canjear: (code: string, redirectUri: string) => Promise<void>;
  alTerminar?: (error: string | null) => void;
  esperaMs?: number;
  nombre?: string;
  ruta?: string;
  /** Dirección del servicio a la que hay que ir; sin él, la de Google. */
  direccion?: (state: string, redirectUri: string) => Promise<string>;
}) {
  const nombre = o.nombre ?? "Google";
  const ruta = o.ruta ?? "/oauth2callback";
  const redirectUri = `http://localhost:${o.puerto}${ruta}`;
  let vivo: { server: Server; state: string; timer: NodeJS.Timeout } | null = null;
  let error: string | null = null;

  const cerrar = async () => {
    const v = vivo;
    vivo = null;
    if (!v) return;
    clearTimeout(v.timer);
    await new Promise<void>((ok) => {
      v.server.close(() => ok());
      v.server.closeAllConnections();
    });
  };
  const terminar = (e: string | null) => {
    error = e;
    o.alTerminar?.(e);
  };
  const igual = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

  return {
    autorizando: () => vivo !== null,
    ultimoError: () => error,
    cerrar,
    /** Abre la espera y devuelve la dirección a la que hay que ir. */
    async iniciar(): Promise<string> {
      await cerrar();
      error = null;
      const state = randomBytes(24).toString("base64url");
      const server = createServer(async (req, res) => {
        const url = new URL(req.url ?? "/", redirectUri);
        const responder = (status: number, texto: string) => {
          res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", Connection: "close" });
          res.end(
            `<!doctype html><html lang="es"><meta name="color-scheme" content="light dark"><title>Hermes</title>` +
              `<body style="font:16px/1.5 system-ui;display:grid;place-items:center;min-height:90vh;margin:0"><p>${texto}</p></body></html>`,
          );
        };
        if (url.pathname !== ruta) return responder(404, "No hay nada aquí.");
        if (vivo?.state !== state || !igual(url.searchParams.get("state") ?? "", state)) {
          return responder(400, "Esta autorización no salió de Hermes o ya venció. Vuelve a intentarlo desde Ajustes.");
        }
        clearTimeout(vivo.timer);
        const code = url.searchParams.get("code");
        let fallo: string | null = null;
        if (!code) fallo = `No diste el permiso en ${nombre}.`;
        else {
          try {
            await o.canjear(code, redirectUri);
          } catch (err) {
            fallo = err instanceof Error ? err.message : String(err);
          }
        }
        responder(200, fallo ? "No se pudo conectar. Vuelve a Hermes para ver el motivo." : `${nombre} quedó conectado. Ya puedes cerrar esta pestaña.`);
        res.on("finish", () => void cerrar());
        terminar(fallo);
      });
      await new Promise<void>((ok, mal) => {
        server.once("error", (e: NodeJS.ErrnoException) =>
          mal(new Error(e.code === "EADDRINUSE" ? `El puerto ${o.puerto} está ocupado por otro programa.` : e.message)),
        );
        server.listen(o.puerto, "127.0.0.1", ok);
      });
      const timer = setTimeout(() => {
        void cerrar();
        terminar(`Pasaron 5 minutos sin respuesta de ${nombre}.`);
      }, o.esperaMs ?? ESPERA_MS);
      timer.unref();
      vivo = { server, state, timer };
      if (o.direccion) {
        try {
          return await o.direccion(state, redirectUri);
        } catch (err) {
          await cerrar();
          throw err;
        }
      }
      return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
        client_id: o.clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: GOOGLE_SCOPES.map((s) => s.scope).join(" "),
        access_type: "offline",
        prompt: "consent", // sin esto Google no siempre devuelve refresh_token
        state,
      })}`;
    },
  };
}
