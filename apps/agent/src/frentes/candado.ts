/**
 * Candado de un agente (`candado: true` en frentes.json): estar en la Mac o tener
 * el teléfono desbloqueado no basta para ver lo que se habla con él. Lo impone el
 * agente, no la pantalla: sin clave (web) o huella (teléfono), sus rutas responden
 * 423 y en la lista y los eventos solo se ve que existe.
 *
 * - Web: la clave la crea el dueño la primera vez. Aquí solo queda su resumen
 *   (scrypt); abrir da un pase en memoria que vence a los 10 min sin uso.
 * - Teléfono: la huella la pide el sistema y la app lo dice en `X-Hermes-Finance`.
 *   Se le cree solo si entró con SU credencial, no con la llave del dashboard.
 *
 * Clave olvidada: borrar `~/.hermes-os/privado/candado.json` en esta Mac. No
 * protege de quien ya puede leer los archivos de tu usuario.
 */
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Context, Hono, Next } from "hono";
import type { EstadoTurno, EventoTurno, Frente, MensajeEnCola } from "@hermes/shared";
import { env } from "../env.js";
import { PRIVADO_DIR } from "./privado.js";
import { getFrente, loadFrentes } from "./store.js";

export const PASE_MS = 10 * 60_000;
const MIN_CLAVE = 6;
const MAX_CLAVE = 200;
const FALLOS_LIBRES = 5;
const archivo = () => join(PRIVADO_DIR, "candado.json");

type Guardada = { sal: string; resumen: string };
type Pase = { pase: string; vence: number };
export type Resultado = ({ ok: true } & Pase) | { ok: false; error: string; esperar?: number };

const resumir = (clave: string, sal: string): Promise<Buffer> =>
  new Promise((ok, no) => scrypt(clave.normalize("NFC"), Buffer.from(sal, "hex"), 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k))));

async function leer(): Promise<Guardada | null> {
  let texto: string;
  try {
    texto = await readFile(archivo(), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
  // Un archivo dañado NO cuenta como «sin clave»: dejaría que cualquiera ponga otra.
  const g = JSON.parse(texto) as Partial<Guardada>;
  if (typeof g.sal !== "string" || typeof g.resumen !== "string") throw new Error("candado.json está dañado.");
  return g as Guardada;
}

async function guardar(clave: string): Promise<void> {
  const sal = randomBytes(16).toString("hex");
  const g: Guardada = { sal, resumen: (await resumir(clave, sal)).toString("hex") };
  await mkdir(PRIVADO_DIR, { recursive: true, mode: 0o700 });
  await writeFile(`${archivo()}.tmp`, JSON.stringify(g), { mode: 0o600 });
  await rename(`${archivo()}.tmp`, archivo());
}

const pases = new Map<string, number>();
let fallos = 0;
let hasta = 0;

function nuevoPase(ahora: number): Pase {
  for (const [p, v] of pases) if (v <= ahora) pases.delete(p);
  const pase = randomBytes(32).toString("base64url");
  pases.set(pase, ahora + PASE_MS);
  return { pase, vence: ahora + PASE_MS };
}

export const paseVale = (pase: string | undefined, ahora = Date.now()): boolean => !!pase && (pases.get(pase) ?? 0) > ahora;
export const hayClave = async (): Promise<boolean> => !!(await leer());

const invalida = (c: unknown): string | null =>
  typeof c !== "string" || c.length < MIN_CLAVE ? `Usa al menos ${MIN_CLAVE} caracteres.` : c.length > MAX_CLAVE ? "Es demasiado larga." : null;

// De a uno: sin esto, muchos intentos a la vez se saltarían la espera.
let fila: Promise<unknown> = Promise.resolve();
function enFila<T>(fn: () => Promise<T>): Promise<T> {
  const r = fila.then(fn);
  fila = r.catch(() => undefined);
  return r;
}

async function comprobar(clave: unknown, ahora: number): Promise<{ ok: true } | { ok: false; error: string; esperar?: number }> {
  if (ahora < hasta) return { ok: false, error: `Demasiados intentos. Espera ${Math.ceil((hasta - ahora) / 1000)} segundos.`, esperar: hasta - ahora };
  const g = await leer();
  if (!g) return { ok: false, error: "Todavía no has creado la clave." };
  const bien = typeof clave === "string" && clave.length <= MAX_CLAVE && timingSafeEqual(await resumir(clave, g.sal), Buffer.from(g.resumen, "hex"));
  if (bien) {
    fallos = 0;
    return { ok: true };
  }
  fallos += 1;
  if (fallos >= FALLOS_LIBRES) hasta = ahora + Math.min(15 * 60_000, 30_000 * 2 ** (fallos - FALLOS_LIBRES));
  return { ok: false, error: "Esa no es la clave." };
}

export const crear = (clave: unknown, ahora = Date.now()): Promise<Resultado> =>
  enFila(async () => {
    const mal = invalida(clave);
    if (mal) return { ok: false, error: mal };
    if (await leer()) return { ok: false, error: "Ya hay una clave." };
    await guardar(clave as string);
    return { ok: true, ...nuevoPase(ahora) };
  });

export const abrir = (clave: unknown, ahora = Date.now()): Promise<Resultado> =>
  enFila(async () => {
    const r = await comprobar(clave, ahora);
    return r.ok ? { ok: true, ...nuevoPase(ahora) } : r;
  });

export const cambiarClave = (actual: unknown, nueva: unknown, ahora = Date.now()): Promise<Resultado> =>
  enFila(async () => {
    const mal = invalida(nueva);
    if (mal) return { ok: false, error: mal };
    const r = await comprobar(actual, ahora);
    if (!r.ok) return r;
    await guardar(nueva as string);
    pases.clear();
    return { ok: true, ...nuevoPase(ahora) };
  });

export function seguir(pase: string | undefined, ahora = Date.now()): number | null {
  if (!paseVale(pase, ahora)) return null;
  pases.set(pase!, ahora + PASE_MS);
  return ahora + PASE_MS;
}

// ── Quién puede ver ─────────────────────────────────────────────────────

type Pedido = { header: (n: string) => string | undefined; query: (n: string) => string | undefined; method: string };

/** El teléfono con la huella puesta. La llave del dashboard no sirve para hacerse pasar por él. */
function telefonoAbierto(r: Pedido, llave: string): boolean {
  if (r.header("X-Hermes-Client") !== "phone" || r.header("X-Hermes-Finance") !== "unlocked") return false;
  const permiso = /^Bearer (.+)$/.exec(r.header("Authorization") ?? "")?.[1];
  return !!llave && !!permiso && permiso !== llave && (r.method !== "GET" || r.query("key") !== llave);
}

export const abiertoPara = (r: Pedido, llave = env.HERMES_API_KEY): boolean =>
  paseVale(r.header("X-Hermes-Candado") ?? (r.method === "GET" ? r.query("candado") : undefined)) || telefonoAbierto(r, llave);

const pedido = (c: Context): Pedido => ({ header: (n) => c.req.header(n), query: (n) => c.req.query(n), method: c.req.method });
export const abierto = (c: Context): boolean => abiertoPara(pedido(c));
export const tapado = (c: Context, f: Frente | undefined): boolean => !!f?.candado && !abierto(c);

/** El agente con candado al que pertenece una conversación, venga su clave como venga. */
export function conCandadoDe(clave: string): Frente | undefined {
  const k = clave.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  return loadFrentes().find((f) => f.candado && `frente_${f.id.replace(/-/g, "_")}` === k);
}

// ── Finanzas ────────────────────────────────────────────────────────────

/** Hay un agente de finanzas con candado: su clave cierra también /finanzas, el chat y la voz de la Mac. */
export const finanzasConCandado = (): boolean => loadFrentes().some((f) => f.finanzas && f.candado);

/** El teléfono con su propia credencial sigue como siempre: allá la huella la pide la app (finance/guard.ts). */
export function finanzasCerradas(c: Context, llave = env.HERMES_API_KEY): boolean {
  if (!finanzasConCandado() || abierto(c)) return false;
  const permiso = /^Bearer (.+)$/.exec(c.req.header("Authorization") ?? "")?.[1];
  return !(c.req.header("X-Hermes-Client") === "phone" && !!llave && !!permiso && permiso !== llave);
}

const TOOLS_DE_PLATA = ["log_transaction", "get_balance", "set_wallet_balance", "correct_last_transaction", "get_finance_summary"];
const DILO = "Las finanzas están bloqueadas. Abre Finanzas en la Mac, escribe tu clave y pregúntame otra vez.";

// ── Lo que se ve cerrado ────────────────────────────────────────────────

const tapar = (m: MensajeEnCola): MensajeEnCola => ({ id: m.id, texto: "", adjuntos: [], ts: m.ts });

/** Que está respondiendo sí se ve; qué, no. */
export const taparEstado = (e: EstadoTurno): EstadoTurno => ({
  turno: e.turno && { ...tapar(e.turno), respuesta: "", proceso: [], imagenes: [], ...(e.turno.error ? { error: "Ábrelo para ver qué pasó." } : {}) },
  cola: e.cola.map(tapar),
});

export function taparEvento(ev: EventoTurno): EventoTurno | null {
  if (ev.k === "estado") return { k: "estado", estado: taparEstado(ev.estado) };
  if (ev.k === "cola") return { k: "cola", cola: ev.cola.map(tapar) };
  if (ev.k === "fin") return ev;
  if (ev.k === "error") return { k: "error", error: "Ábrelo para ver qué pasó." };
  return null;
}

// ── Rutas ───────────────────────────────────────────────────────────────

/** Va ANTES que las demás rutas: aquí se corta todo lo de un agente cerrado. */
export function mountCandado(app: Hono): void {
  const cerrar = async (c: Context, f: Frente | undefined, next: Next) => {
    if (tapado(c, f)) return c.json({ error: `${f!.nombre} está bloqueado.`, candado: true }, 423);
    await next();
    // Ni el navegador guarda copia de lo que solo se ve abierto.
    if (f?.candado) c.res.headers.set("Cache-Control", "no-store");
  };
  const frente = (c: Context, next: Next) => cerrar(c, getFrente(c.req.param("id")), next);
  app.use("/frentes/:id", frente);
  app.use("/frentes/:id/*", frente);
  const conversacion = (c: Context, next: Next) => cerrar(c, conCandadoDe(c.req.param("project") ?? ""), next);
  app.use("/conversations/:project", conversacion);
  app.use("/conversations/:project/*", conversacion);
  app.use("/v1/chat/completions", (c, next) => cerrar(c, getFrente(c.req.header("X-Hermes-Front")), next));
  const plata = async (c: Context, next: Next) => {
    // El aviso del banco entra siempre: solo suma movimientos.
    const aviso = c.req.method === "POST" && c.req.path === "/finance/notifications";
    if (!aviso && finanzasCerradas(c)) return c.json({ error: "Finanzas está bloqueado.", candado: true }, 423);
    await next();
    if (finanzasConCandado()) c.res.headers.set("Cache-Control", "no-store");
  };
  app.use("/finance/*", plata);
  // La voz dice el texto tal cual: por eso va con 200 y no con 423.
  for (const t of TOOLS_DE_PLATA) app.use(`/tools/${t}`, async (c, next) => (finanzasCerradas(c) ? c.json({ ok: false, error: DILO, text: DILO, candado: true }) : next()));
  // El asesor de /finanzas: sus cifras viajan en cada turno.
  const asesor = async (c: Context, next: Next, proyecto: string | undefined) => (proyecto?.toLowerCase() === "vida" && finanzasCerradas(c) ? c.json({ error: "Finanzas está bloqueado.", candado: true }, 423) : next());
  app.use("/v1/chat/completions", (c, next) => asesor(c, next, c.req.header("X-Hermes-Project")));
  app.use("/conversations/:project", (c, next) => asesor(c, next, c.req.param("project")));
  app.use("/conversations/:project/*", (c, next) => asesor(c, next, c.req.param("project")));
  app.use("/permisos", (c, next) => cerrar(c, getFrente(c.req.query("frente")), next));

  const cuerpo = async (c: Context) => ((await c.req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const responder = (c: Context, r: Resultado) => c.json(r, r.ok ? 200 : r.esperar ? 429 : 403);
  app.get("/candado", async (c) => c.json({ hayClave: await hayClave(), abierto: abierto(c), finanzas: finanzasConCandado() }));
  app.post("/candado", async (c) => responder(c, await crear((await cuerpo(c)).clave)));
  app.post("/candado/abrir", async (c) => responder(c, await abrir((await cuerpo(c)).clave)));
  app.post("/candado/cambiar", async (c) => {
    const b = await cuerpo(c);
    return responder(c, await cambiarClave(b.actual, b.nueva));
  });
  app.post("/candado/seguir", (c) => {
    const vence = seguir(c.req.header("X-Hermes-Candado"));
    return vence ? c.json({ ok: true, vence }) : c.json({ ok: false, error: "Se bloqueó." }, 423);
  });
  app.post("/candado/cerrar", (c) => {
    pases.delete(c.req.header("X-Hermes-Candado") ?? "");
    return c.json({ ok: true });
  });
}
