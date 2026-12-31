/**
 * Una sola conversación entre la Mac y la nube. Cada lado publica SOLO lo que se
 * habló en él y junta lo del otro: como nadie edita ni borra lo ajeno, no hay
 * choques aunque los dos hayan estado sin red. Lo recibido lleva `de`, así nunca
 * se devuelve a quien lo mandó.
 *
 * La Mac no publica un intercambio que nombre a un cliente o parezca tener una
 * clave (`saltar` de ~/.hermes-os/nube-notas.json). Sin ese archivo no publica nada.
 */
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { FRENTE_GENERAL } from "@hermes/shared";
import { DATA_DIR, getConversation, recibir, type StoredMessage } from "../conversations.js";
import { esPrivada } from "../frentes/privado.js";
import { loadFrentes, readJson, writeJson } from "../frentes/store.js";
import { dejar, leer, leerConfig, listar, type NubeConfig } from "./buzon.js";
import { enNube } from "./modo.js";

export type Lado = "mac" | "nube";
export type Mensaje = Pick<StoredMessage, "role" | "content" | "ts" | "segundos">;

const MAX = 80;
const CLAVE = /sk-[\w-]{16,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|hap_[\w-]{16,}|AKIA[0-9A-Z]{16}|eyJ[\w-]{20,}\.|-----BEGIN|lin_api_|xox[bp]-|AIza[\w-]{30,}|(contraseña|password|clave|api[_ ]?key|token)["` ]*[:=] *["`]?[\w@#$%-]{8,}/i;

/** Lo propio de este lado, listo para publicar. Pregunta y respuesta salen juntas o no salen. */
export function paraPublicar(msgs: StoredMessage[], saltar: RegExp | null): Mensaje[] {
  const propios = msgs.filter((m) => !m.de && !m.card);
  const texto = (m: StoredMessage) => `${m.content}${m.adjuntos?.length ? `\n(${m.role === "user" ? "Adjuntó" : "Creó"}: ${m.adjuntos.map((a) => a.nombre).join(", ")})` : ""}`.trim();
  const fuera = new Set(propios.filter((m) => CLAVE.test(texto(m)) || saltar?.test(texto(m))).map((m) => m.ts));
  return propios
    .filter((m) => !fuera.has(m.ts) && texto(m))
    .slice(-MAX)
    .map((m) => ({ role: m.role, content: texto(m), ts: m.ts, ...(m.segundos ? { segundos: m.segundos } : {}) }));
}

/** Lo que falta por juntar, desde la última marca. Lo que no tiene forma de mensaje se ignora. */
export function nuevos(dato: unknown, marca: string): Mensaje[] {
  const lista = (dato as { mensajes?: unknown } | null)?.mensajes;
  if (!Array.isArray(lista)) return [];
  return lista
    .filter((m): m is Mensaje => !!m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && typeof m.ts === "string" && Number.isFinite(Date.parse(m.ts)) && m.ts > marca)
    .slice(-MAX)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 60_000), ts: m.ts, ...(typeof m.segundos === "number" ? { segundos: m.segundos } : {}) }));
}

/** Lo hablado en el otro lado después de la última respuesta de este: el agente aún no lo sabe. */
export function sinContar(msgs: StoredMessage[]): StoredMessage[] {
  const ultima = msgs.filter((m) => !m.de && m.role === "assistant" && !m.card).at(-1)?.ts ?? "";
  return msgs.filter((m) => m.de && (m.llegado ?? m.ts) > ultima).slice(-12);
}

export const otroLado = (l: Lado): Lado => (l === "mac" ? "nube" : "mac");
const conv = (id: string) => `frente:${id}`;
const MARCAS = join(DATA_DIR, "charlas.json");

interface Reglas {
  ids: string[];
  saltar: RegExp | null;
}

async function reglas(): Promise<Reglas | null> {
  if (enNube()) return { ids: loadFrentes().map((f) => f.id), saltar: null };
  try {
    const c = JSON.parse(await readFile(join(homedir(), ".hermes-os", "nube-notas.json"), "utf8")) as { saltar?: string; agentes?: string[] };
    return c.saltar ? { ids: [FRENTE_GENERAL, ...(c.agentes ?? [])].filter((id) => !esPrivada(conv(id))), saltar: new RegExp(c.saltar, "i") } : null;
  } catch {
    return null;
  }
}

const publicado = new Map<string, string>();
const visto = new Map<string, string>();

export async function sincronizar(c: NubeConfig, lado: Lado, r: Reglas): Promise<void> {
  for (const id of r.ids) {
    const mensajes = paraPublicar(await getConversation(conv(id)), r.saltar);
    const huella = JSON.stringify(mensajes);
    if (!mensajes.length || publicado.get(id) === huella) continue;
    await dejar(c, `charlas/${lado}/${id}.json`, { mensajes });
    publicado.set(id, huella);
  }
  const otro = otroLado(lado);
  const marcas = await readJson<Record<string, string>>(MARCAS, {});
  for (const { nombre, etag } of await listar(c, `charlas/${otro}/`)) {
    const id = nombre.slice(`charlas/${otro}/`.length).replace(/\.json$/, "");
    if (!r.ids.includes(id) || visto.get(id) === etag) continue;
    const llegan = nuevos(await leer(c, nombre), marcas[id] ?? "");
    if (llegan.length) {
      await recibir(conv(id), llegan.map((m) => ({ ...m, sessionId: `frente-${id}`, de: otro, llegado: new Date().toISOString() })));
      marcas[id] = llegan.reduce((a, m) => (m.ts > a ? m.ts : a), marcas[id] ?? "");
      await writeJson(MARCAS, marcas);
    }
    visto.set(id, etag);
  }
}

let reloj: NodeJS.Timeout | null = null;
/** Un agente de ensayo en la Mac no participa: publicaría conversaciones de prueba. */
export function iniciarCharlas(): void {
  if (reloj || (!enNube() && process.env.HERMES_JOBS === "off")) return;
  let ocupado = false;
  let error = "";
  const vuelta = async () => {
    if (ocupado) return;
    ocupado = true;
    try {
      const [c, r] = await Promise.all([leerConfig(), reglas()]);
      if (c && r) await sincronizar(c, enNube() ? "nube" : "mac", r);
      error = "";
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      if (m !== error) console.error("[charlas] no se pudo sincronizar:", (error = m).slice(0, 160));
    } finally {
      ocupado = false;
    }
  };
  reloj = setInterval(() => void vuelta(), enNube() ? 5_000 : 15_000);
  reloj.unref();
  void vuelta();
}
