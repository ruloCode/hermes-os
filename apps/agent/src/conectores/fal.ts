/**
 * Imágenes con fal. Van por su cola (una imagen puede tardar más que una
 * petición normal) y se guardan como adjuntos del agente: se ven en la
 * conversación, el modelo las abre con Read y se pueden publicar.
 */
import type { Adjunto } from "@hermes/shared";
import { ADJUNTO_MAX, abrirAdjunto, guardarAdjunto } from "../frentes/adjuntos.js";
import { PermisoRechazado } from "./registro.js";

const MODELO = "google/nano-banana-3";
const COLA = "https://queue.fal.run/";
const LIMITE_MS = 4 * 60_000;
export const FORMATOS = ["1:1", "4:5", "3:4", "9:16", "16:9", "4:3", "3:2", "2:3"] as const;

export interface PedidoImagen {
  descripcion: string;
  nombre: string;
  formato: (typeof FORMATOS)[number];
  cantidad: number;
  /** PNG sin fondo. */
  sin_fondo?: boolean;
  /** Ids de imágenes de esta conversación que sirven de base. */
  referencias: string[];
}

interface Opciones {
  fetch?: typeof fetch;
  signal?: AbortSignal;
  esperaMs?: number;
  /** Carpeta de estado (los tests usan una temporal). */
  home?: string;
}

const auth = (llave: string) => ({ Authorization: `Key ${llave}` });

/** Leer un precio no cuesta y sí revisa la llave. */
export async function probarFal(llave: string, f: typeof fetch = fetch): Promise<null> {
  const res = await f(`https://api.fal.ai/v1/models/pricing?endpoint_id=${encodeURIComponent(MODELO)}`, { headers: auth(llave), signal: AbortSignal.timeout(8_000) });
  if (res.status === 401 || res.status === 403) throw new PermisoRechazado("fal ya no acepta la llave. Cámbiala y vuelve a comprobar.");
  if (!res.ok) throw new Error(`fal respondió ${res.status}.`);
  return null;
}

async function motivo(res: Response): Promise<string> {
  const t = await res.text().catch(() => "");
  if (res.status === 401) return "fal ya no acepta la llave.";
  try {
    const d = (JSON.parse(t) as { detail?: unknown }).detail;
    if (typeof d === "string") return d.slice(0, 300);
    if (Array.isArray(d)) return d.map((x: { msg?: string }) => x.msg ?? "").join(" ").slice(0, 300);
  } catch {
    /* no era JSON */
  }
  return `fal respondió ${res.status}.`;
}

/** La llave solo viaja a la cola de fal, diga lo que diga la respuesta. */
function deLaCola(url: unknown): string {
  if (typeof url !== "string" || !url.startsWith(COLA)) throw new Error("fal dio una dirección que no es válida.");
  return url;
}

export async function generarImagenes(llave: string, frente: string, p: PedidoImagen, o: Opciones = {}): Promise<Adjunto[]> {
  const f = o.fetch ?? fetch;
  const limite = AbortSignal.timeout(LIMITE_MS);
  const signal = o.signal ? AbortSignal.any([o.signal, limite]) : limite;
  const bases = await Promise.all(
    p.referencias.map(async (id) => {
      const a = await abrirAdjunto(frente, id, o.home);
      if (a?.adjunto.tipo !== "imagen") throw new Error(`La imagen de referencia ${id} no está en esta conversación.`);
      return `data:${a.adjunto.mime};base64,${a.bytes.toString("base64")}`;
    }),
  );
  const pedido = await f(`${COLA}${MODELO}${bases.length ? "/edit" : ""}`, {
    method: "POST",
    headers: { ...auth(llave), "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: p.descripcion, aspect_ratio: p.formato, num_images: p.cantidad, output_format: p.sin_fondo ? "png" : "jpeg", ...(p.sin_fondo ? { background: "transparent" } : {}), ...(bases.length ? { image_urls: bases } : {}) }),
    signal,
  });
  if (!pedido.ok) throw new Error(await motivo(pedido));
  const cola = (await pedido.json()) as { status_url?: string; response_url?: string; cancel_url?: string };
  const [estadoUrl, resultadoUrl] = [deLaCola(cola.status_url), deLaCola(cola.response_url)];

  let res: Response;
  try {
    for (;;) {
      const e = await f(estadoUrl, { headers: auth(llave), signal });
      if (!e.ok) throw new Error(await motivo(e));
      if (((await e.json()) as { status?: string }).status === "COMPLETED") break;
      await new Promise((r) => setTimeout(r, o.esperaMs ?? 1_500));
      signal.throwIfAborted();
    }
    res = await f(resultadoUrl, { headers: auth(llave), signal });
  } catch (err) {
    // Detener el turno también detiene el gasto, si todavía no había empezado.
    if (signal.aborted && cola.cancel_url?.startsWith(COLA)) void f(cola.cancel_url, { method: "PUT", headers: auth(llave) }).catch(() => undefined);
    if (limite.aborted) throw new Error("fal tardó demasiado y se canceló.");
    throw err;
  }
  if (!res.ok) throw new Error(await motivo(res));
  const { images = [] } = (await res.json()) as { images?: { url?: string }[] };
  if (!images.length) throw new Error("fal no devolvió ninguna imagen.");
  return Promise.all(
    images.map(async ({ url }, i) => {
      if (!url?.startsWith("https://")) throw new Error("fal dio una dirección que no es válida.");
      const img = await f(url, { signal });
      if (!img.ok) throw new Error("La imagen se creó pero no se pudo descargar.");
      if (Number(img.headers.get("content-length")) > ADJUNTO_MAX) throw new Error("La imagen pesa más de 25 MB.");
      return guardarAdjunto(frente, { name: `${p.nombre}${images.length > 1 ? ` ${i + 1}` : ""}.${p.sin_fondo ? "png" : "jpg"}`, bytes: new Uint8Array(await img.arrayBuffer()) }, o.home);
    }),
  );
}
