/**
 * Apps conectadas por MCP remoto con OAuth.
 *
 * El permiso vive en ~/.hermes-os/secrets/apps/<id>.json (600) y no sale de este
 * proceso: el CLI habla con un MCP local (puente.ts) que reenvía. Quién usa cada
 * app está en ~/.hermes-os/conectores.json.
 */
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { auth, UnauthorizedError, type OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { OAuthClientInformationMixed, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import type { AppCatalogo } from "./catalogo.js";
import { crearConsentimiento } from "./google-consentimiento.js";
import { PermisoRechazado } from "./registro.js";

interface Guardado {
  cliente?: OAuthClientInformationMixed;
  tokens?: OAuthTokens;
  /** Cuándo vence el token de acceso (ms). */
  venceMs?: number;
  /** El dueño la conectó alguna vez y no la ha desconectado. */
  conectada?: boolean;
  /** Las herramientas de la última vez que respondió: el agente las conoce sin esperar a la red. */
  herramientas?: Tool[];
}

function leerJson<T>(ruta: string, vacio: T): T {
  try {
    return JSON.parse(readFileSync(ruta, "utf8")) as T;
  } catch {
    return vacio;
  }
}
function escribirJson(ruta: string, datos: unknown): void {
  mkdirSync(dirname(ruta), { recursive: true, mode: 0o700 });
  const tmp = `${ruta}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(datos, null, 2)}\n`, { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, ruta);
}

/** Una autorización en curso: nada se guarda hasta que termina, así el permiso anterior sigue sirviendo. */
interface Intento {
  state: string;
  url?: URL;
  verificador?: string;
  cliente?: OAuthClientInformationMixed;
}

/** Sin la marca de solo lectura del servicio, se trata como un cambio. */
export const escribe = (t: Pick<Tool, "annotations">): boolean => t.annotations?.readOnlyHint !== true;

const RUTA = "/callback";
const LLAMADA_MS = 90_000;

export function crearApps(o: { catalogo: AppCatalogo[]; dir: string; puerto: number; alConectar?: (id: string) => void }) {
  const archivo = (id: string) => join(o.dir, "secrets", "apps", `${id}.json`);
  const archivoUso = join(o.dir, "conectores.json");
  const memoria = new Map<string, Guardado>();
  const vivos = new Map<string, Promise<Client>>();
  const renovando = new Map<string, Promise<void>>();
  const errores = new Map<string, string | null>();
  let uso: Record<string, string[]> | null = null;
  let consentimiento: { app: string; c: ReturnType<typeof crearConsentimiento> } | null = null;

  const app = (id: string): AppCatalogo => {
    const a = o.catalogo.find((x) => x.id === id);
    if (!a) throw new Error("Esa app no existe.");
    return a;
  };
  const leer = (id: string): Guardado => {
    let g = memoria.get(id);
    if (!g) memoria.set(id, (g = leerJson<Guardado>(archivo(id), {})));
    return g;
  };
  const guardar = (id: string, cambio: Partial<Guardado>) => {
    const g = { ...leer(id), ...cambio };
    memoria.set(id, g);
    escribirJson(archivo(id), g);
  };
  const usos = () => (uso ??= leerJson<Record<string, string[]>>(archivoUso, {}));

  /** `intento` solo existe mientras el dueño autoriza: fuera de eso nunca se abre un navegador. */
  function proveedor(id: string, intento?: Intento): OAuthClientProvider {
    const redirect = `http://localhost:${o.puerto}${RUTA}`;
    return {
      redirectUrl: redirect,
      clientMetadata: { client_name: "Hermes", redirect_uris: [redirect], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" },
      ...(intento ? { state: () => intento.state } : {}),
      clientInformation: () => (intento ? intento.cliente : leer(id).cliente),
      saveClientInformation: (cliente) => {
        if (intento) intento.cliente = cliente;
        else guardar(id, { cliente });
      },
      tokens: () => (intento ? undefined : leer(id).tokens),
      saveTokens: (tokens) =>
        guardar(id, {
          // Al renovar, no todos devuelven otro refresh_token: sigue valiendo el que había.
          tokens: { ...tokens, refresh_token: tokens.refresh_token ?? (intento ? undefined : leer(id).tokens?.refresh_token) },
          venceMs: tokens.expires_in ? Date.now() + tokens.expires_in * 1000 : undefined,
          ...(intento ? { cliente: intento.cliente } : {}),
        }),
      redirectToAuthorization: (url) => {
        if (!intento) throw new UnauthorizedError("Hay que volver a autorizar.");
        intento.url = url;
      },
      saveCodeVerifier: (v) => {
        if (intento) intento.verificador = v;
      },
      codeVerifier: () => intento?.verificador ?? "",
      invalidateCredentials: (que) => {
        if (intento) return;
        if (que === "all" || que === "client") guardar(id, { cliente: undefined, tokens: undefined });
        else if (que === "tokens") guardar(id, { tokens: undefined });
      },
    };
  }

  /** Renueva antes de que venza y una sola vez: varios servicios anulan el permiso si se usa dos veces. */
  async function alDia(id: string): Promise<void> {
    const g = leer(id);
    if (!g.tokens) throw new UnauthorizedError("Sin permiso.");
    if (!g.venceMs || g.venceMs - Date.now() > 60_000 || !g.tokens.refresh_token) return;
    let r = renovando.get(id);
    if (!r) {
      r = auth(proveedor(id), { serverUrl: app(id).url })
        .then((x) => {
          if (x !== "AUTHORIZED") throw new UnauthorizedError("Hay que volver a autorizar.");
        })
        .finally(() => renovando.delete(id));
      renovando.set(id, r);
    }
    await r;
  }

  const soltar = (id: string) => {
    const c = vivos.get(id);
    vivos.delete(id);
    void c?.then((x) => x.close()).catch(() => undefined);
  };

  async function cliente(id: string): Promise<Client> {
    await alDia(id);
    let c = vivos.get(id);
    if (!c) {
      c = (async () => {
        const cl = new Client({ name: "Hermes", version: "1.0.0" });
        await cl.connect(new StreamableHTTPClientTransport(new URL(app(id).url), { authProvider: proveedor(id) }));
        return cl;
      })();
      vivos.set(id, c);
      c.catch(() => vivos.get(id) === c && vivos.delete(id));
    }
    return c;
  }

  /** Un permiso rechazado se distingue de una caída: el primero espera al dueño. */
  async function con<T>(id: string, fn: (c: Client) => Promise<T>): Promise<T> {
    try {
      return await fn(await cliente(id));
    } catch (err) {
      soltar(id);
      if (err instanceof UnauthorizedError || !leer(id).tokens) throw new PermisoRechazado(`${app(id).nombre} ya no acepta el permiso. Vuelve a conectarla.`);
      throw err;
    }
  }

  const apps = {
    catalogo: o.catalogo,
    conectada: (id: string) => leer(id).conectada === true,
    herramientas: (id: string): Tool[] => leer(id).herramientas ?? [],
    autorizando: (id: string) => consentimiento?.app === id && consentimiento.c.autorizando(),
    error: (id: string) => errores.get(id) ?? null,

    /** Dirección donde el dueño da el permiso. */
    async iniciar(id: string, frente?: string): Promise<string> {
      const a = app(id);
      await consentimiento?.c.cerrar();
      errores.set(id, null);
      let intento: Intento | null = null;
      const c = crearConsentimiento({
        clientId: "",
        puerto: o.puerto,
        ruta: RUTA,
        nombre: a.nombre,
        async direccion(state) {
          const i: Intento = { state };
          intento = i;
          const r = await auth(proveedor(id, i), { serverUrl: a.url });
          if (r !== "REDIRECT" || !i.url) throw new Error(`${a.nombre} no dio una dirección para autorizar.`);
          if (!/^https?:$/.test(i.url.protocol)) throw new Error(`${a.nombre} dio una dirección que no es válida.`);
          return i.url.href;
        },
        async canjear(code) {
          if (!intento) throw new Error("La autorización ya venció.");
          await auth(proveedor(id, intento), { serverUrl: a.url, authorizationCode: code });
          soltar(id);
          guardar(id, { conectada: true });
          if (frente && !usos()[id]) apps.elegirAgentes(id, [frente]);
          // Conectada de verdad = responde con sus herramientas.
          await apps.probar(id);
        },
        alTerminar(error) {
          errores.set(id, error);
          o.alConectar?.(id);
        },
      });
      consentimiento = { app: id, c };
      return c.iniciar();
    },

    /** Pide las herramientas: si responde, funciona. */
    async probar(id: string): Promise<string | null> {
      const tools: Tool[] = [];
      await con(id, async (c) => {
        let cursor: string | undefined;
        do {
          const r = await c.listTools(cursor ? { cursor } : undefined, { timeout: 20_000 });
          tools.push(...r.tools);
          cursor = r.nextCursor;
        } while (cursor && tools.length < 500);
      });
      guardar(id, { herramientas: tools });
      return null;
    },

    async llamar(id: string, herramienta: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<CallToolResult> {
      return con(id, (c) => c.callTool({ name: herramienta, arguments: args }, undefined, { timeout: LLAMADA_MS, ...(signal ? { signal } : {}) })) as Promise<CallToolResult>;
    },

    async desconectar(id: string): Promise<void> {
      app(id);
      if (consentimiento?.app === id) await consentimiento.c.cerrar();
      soltar(id);
      memoria.delete(id);
      errores.delete(id);
      rmSync(archivo(id), { force: true });
      const { [id]: _fuera, ...resto } = usos();
      uso = resto;
      escribirJson(archivoUso, resto);
    },

    agentes: (id: string): string[] => usos()[id] ?? [],
    elegirAgentes(id: string, frentes: string[]): void {
      app(id);
      uso = { ...usos(), [id]: [...new Set(frentes)] };
      escribirJson(archivoUso, uso);
    },
    /** Apps que un agente puede usar ahora. */
    de: (frente: string): AppCatalogo[] => o.catalogo.filter((a) => apps.conectada(a.id) && apps.agentes(a.id).includes(frente)),
    cerrar: async () => {
      await consentimiento?.c.cerrar();
      for (const id of [...vivos.keys()]) soltar(id);
    },
  };
  return apps;
}

export type Apps = ReturnType<typeof crearApps>;
