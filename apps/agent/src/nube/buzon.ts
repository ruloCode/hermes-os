/**
 * Buzón privado en Azure Storage: Hermes deja pedidos y lee avances; el servidor
 * hace lo contrario. Nadie se conecta a nadie. El permiso sale de la sesión de
 * `az` de esta máquina (sin llaves guardadas): ver infra/nube.
 *
 * Cuando Hermes corre EN el servidor el buzón es una carpeta: escribe en `entra/`
 * y lee en `sale/`, que para él es de solo lectura. Así no necesita permiso de Azure.
 */
import { execFile } from "node:child_process";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { RepoNube } from "@hermes/shared";

const run = promisify(execFile);

export interface NubeConfig {
  buzon: string;
  /** En el servidor: la carpeta que hace de buzón (reemplaza a los dos de arriba y abajo). */
  carpeta?: string;
  /** Carpeta de la sesión de `az` con acceso al buzón. */
  sesion: string;
  repos: RepoNube[];
}

/** `~/.hermes-os/nube.json`. Sin archivo, Hermes no tiene nube y no la muestra. */
export async function leerConfig(): Promise<NubeConfig | null> {
  try {
    const c = JSON.parse(await readFile(join(homedir(), ".hermes-os", "nube.json"), "utf8")) as NubeConfig;
    return (c.carpeta || /^[a-z0-9]{3,24}$/.test(c.buzon)) && Array.isArray(c.repos) ? c : null;
  } catch {
    return null;
  }
}

let permiso: { valor: string; hasta: number } | null = null;
let pidiendo: Promise<string> | null = null;

async function token(c: NubeConfig): Promise<string> {
  if (permiso && permiso.hasta - Date.now() > 5 * 60_000) return permiso.valor;
  pidiendo ??= run("az", ["account", "get-access-token", "--resource", "https://storage.azure.com/", "-o", "json"], {
    env: { PATH: process.env.PATH, HOME: homedir(), AZURE_CONFIG_DIR: c.sesion },
    timeout: 30_000,
  })
    .then(({ stdout }) => {
      const j = JSON.parse(stdout) as { accessToken: string; expires_on: number };
      permiso = { valor: j.accessToken, hasta: Number(j.expires_on) * 1000 };
      return permiso.valor;
    })
    .catch(() => {
      throw new Error("La sesión de Azure de esta máquina venció. Hay que volver a entrar.");
    })
    .finally(() => (pidiendo = null));
  return pidiendo;
}

async function pedir(c: NubeConfig, ruta: string, init: { method?: string; body?: string } = {}): Promise<Response> {
  const res = await fetch(`https://${c.buzon}.blob.core.windows.net/buzon${ruta}`, {
    method: init.method ?? "GET",
    body: init.body,
    headers: {
      Authorization: `Bearer ${await token(c)}`,
      "x-ms-version": "2023-11-03",
      ...(init.method === "PUT" ? { "x-ms-blob-type": "BlockBlob", "Content-Type": "application/json" } : {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok && res.status !== 404) throw new Error(`Azure respondió ${res.status}.`);
  return res;
}

export interface Entrada {
  nombre: string;
  etag: string;
}

export function leerLista(xml: string): Entrada[] {
  return [...xml.matchAll(/<Blob>([\s\S]*?)<\/Blob>/g)].flatMap(([, b]) => {
    const nombre = b!.match(/<Name>([^<]+)<\/Name>/)?.[1];
    return nombre ? [{ nombre, etag: b!.match(/<Etag>([^<]+)<\/Etag>/)?.[1] ?? "" }] : [];
  });
}

/** Lo que Hermes deja va en `entra/`; lo que publica el servidor, en `sale/`. */
const enCarpeta = (c: NubeConfig, nombre: string) => join(c.carpeta!, /^(pedidos|detener|entregar|charlas\/nube)\//.test(nombre) ? "entra" : "sale", nombre);

async function listarCarpeta(c: NubeConfig, prefijo: string): Promise<Entrada[]> {
  const nombres = (await readdir(enCarpeta(c, prefijo)).catch(() => [])).filter((n) => !n.endsWith(".tmp")).sort();
  const hay = await Promise.all(nombres.map(async (n) => ({ nombre: `${prefijo}${n}`, etag: String((await stat(enCarpeta(c, prefijo + n)).catch(() => null))?.mtimeMs ?? "") })));
  return hay.filter((e) => e.etag);
}

export const listar = async (c: NubeConfig, prefijo: string): Promise<Entrada[]> =>
  c.carpeta ? listarCarpeta(c, prefijo) : leerLista(await (await pedir(c, `?restype=container&comp=list&prefix=${encodeURIComponent(prefijo)}`)).text());

export async function leer<T>(c: NubeConfig, nombre: string): Promise<T | null> {
  if (c.carpeta) return readFile(enCarpeta(c, nombre), "utf8").then((t) => JSON.parse(t) as T, () => null);
  const res = await pedir(c, `/${nombre}`);
  return res.status === 404 ? null : ((await res.json()) as T);
}

export const dejar = async (c: NubeConfig, nombre: string, dato: unknown): Promise<void> => {
  if (c.carpeta) {
    const ruta = enCarpeta(c, nombre);
    await mkdir(join(ruta, ".."), { recursive: true });
    await writeFile(`${ruta}.tmp`, JSON.stringify(dato));
    return rename(`${ruta}.tmp`, ruta);
  }
  await pedir(c, `/${nombre}`, { method: "PUT", body: JSON.stringify(dato) });
};

export const quitar = async (c: NubeConfig, nombre: string): Promise<boolean> =>
  c.carpeta ? rm(enCarpeta(c, nombre)).then(() => true, () => false) : (await pedir(c, `/${nombre}`, { method: "DELETE" })).ok;
