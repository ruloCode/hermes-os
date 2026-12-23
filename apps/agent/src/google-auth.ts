/**
 * El permiso de Google (UNO para Calendar, Gmail y YouTube).
 *
 * El refresh token sale de ~/.hermes-os/secrets/google.json (lo escribe
 * «Reconectar» en Ajustes o `google:auth`) y, si no está, del .env. Cuando
 * Google lo rechaza se anota y NO se vuelve a pedir hasta que cambie: el
 * dashboard consulta la agenda todo el tiempo y cada consulta era un intento.
 */
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { env } from "./env.js";
import { HERMES_HOME } from "./home.js";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_TOKEN_PATH = join(HERMES_HOME, "secrets", "google.json");

export const GOOGLE_SCOPES: { scope: string; para: string }[] = [
  { scope: "https://www.googleapis.com/auth/calendar.events", para: "el calendario" },
  { scope: "https://www.googleapis.com/auth/youtube.upload", para: "subir videos a YouTube" },
  // upload es SOLO de escritura: para verificar que un video quedó público hace falta lectura.
  { scope: "https://www.googleapis.com/auth/youtube.readonly", para: "leer el canal de YouTube" },
  // Métricas por día y curva de retención; sin él se degrada al acumulado de la Data API.
  { scope: "https://www.googleapis.com/auth/yt-analytics.readonly", para: "las métricas de YouTube" },
  // Solo lectura a propósito: con este scope Hermes no puede enviar, borrar ni archivar correo.
  { scope: "https://www.googleapis.com/auth/gmail.readonly", para: "leer el correo" },
];

/** Google rechazó el permiso: reintentar no sirve, hay que volver a autorizar. */
export class PermisoGoogleVencido extends Error {
  constructor() {
    super("Google ya no acepta el permiso. Reconéctalo en Ajustes, Conectores.");
    this.name = "PermisoGoogleVencido";
  }
}

export interface AlmacenToken {
  leer(): string;
  guardar(refreshToken: string): void;
}

export function almacenEnDisco(path = GOOGLE_TOKEN_PATH, respaldo = env.GOOGLE_OAUTH_REFRESH_TOKEN): AlmacenToken {
  return {
    leer() {
      try {
        const t = (JSON.parse(readFileSync(path, "utf8")) as { refresh_token?: unknown }).refresh_token;
        if (typeof t === "string" && t) return t;
      } catch {
        /* no existe o está roto: vale el del .env */
      }
      return respaldo;
    },
    guardar(refresh_token) {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      const tmp = `${path}.${process.pid}.tmp`;
      writeFileSync(tmp, `${JSON.stringify({ refresh_token, saved_at: new Date().toISOString() })}\n`, { mode: 0o600 });
      chmodSync(tmp, 0o600);
      renameSync(tmp, path);
    },
  };
}

const PERMANENTES = new Set(["invalid_grant", "invalid_client", "unauthorized_client"]);

export function crearGoogleAuth(o: {
  clientId: string;
  clientSecret: string;
  almacen: AlmacenToken;
  fetch?: typeof fetch;
  now?: () => number;
}) {
  const pedir = o.fetch ?? fetch;
  const now = o.now ?? Date.now;
  let refresh = o.almacen.leer();
  let cache: { token: string; expMs: number; scopes: string[] } | null = null;
  let rechazado = false;
  let enCurso: Promise<string> | null = null;

  const post = (params: Record<string, string>) =>
    pedir(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: o.clientId, client_secret: o.clientSecret, ...params }),
      signal: AbortSignal.timeout(15_000),
    });
  const leerCuerpo = async (res: Response) =>
    ((await res.json().catch(() => ({}))) ?? {}) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string };

  async function renovar(): Promise<string> {
    const usado = refresh;
    const res = await post({ refresh_token: usado, grant_type: "refresh_token" });
    const j = await leerCuerpo(res);
    if (!res.ok || !j.access_token) {
      if (j.error && PERMANENTES.has(j.error)) {
        // Si se reconectó mientras esta petición viajaba, el rechazo es del permiso viejo.
        if (usado === refresh) {
          rechazado = true;
          console.error(`[hermes] Google rechazó el permiso (${j.error}); no se reintenta hasta reconectar`);
        }
        throw new PermisoGoogleVencido();
      }
      throw new Error(`Google no renovó el permiso (HTTP ${res.status}${j.error ? ` ${j.error}` : ""})`);
    }
    if (usado === refresh) {
      cache = { token: j.access_token, expMs: now() + ((j.expires_in ?? 3600) - 60) * 1000, scopes: (j.scope ?? "").split(" ").filter(Boolean) };
    }
    return j.access_token;
  }

  return {
    configurado: () => Boolean(o.clientId && o.clientSecret && refresh),
    /** Hay cliente OAuth: se puede autorizar aunque todavía no haya permiso. */
    conCliente: () => Boolean(o.clientId && o.clientSecret),
    async accessToken(): Promise<string> {
      if (rechazado) throw new PermisoGoogleVencido();
      if (cache && now() < cache.expMs) return cache.token;
      enCurso ??= renovar().finally(() => {
        enCurso = null;
      });
      return enCurso;
    },
    /** Para qué falta permiso, según lo que Google dijo al renovar (vacío = nada o no lo dijo). */
    faltantes(): string[] {
      if (!cache?.scopes.length) return [];
      const dados = new Set(cache.scopes);
      return GOOGLE_SCOPES.filter((s) => !dados.has(s.scope)).map((s) => s.para);
    },
    async canjear(code: string, redirectUri: string): Promise<void> {
      const res = await post({ code, redirect_uri: redirectUri, grant_type: "authorization_code" });
      const j = await leerCuerpo(res);
      if (!res.ok || !j.refresh_token) throw new Error(`Google no entregó el permiso (${j.error ?? `HTTP ${res.status}`}).`);
      o.almacen.guardar(j.refresh_token);
      refresh = j.refresh_token;
      cache = null;
      enCurso = null;
      rechazado = false;
    },
  };
}

export const googleAuth = crearGoogleAuth({
  clientId: env.GOOGLE_OAUTH_CLIENT_ID,
  clientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET,
  almacen: almacenEnDisco(),
});
