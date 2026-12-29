/**
 * Postiz: los canales del dueño y su calendario de publicaciones. Todo se revisa
 * ANTES de pedir el sí: una publicación mal armada se acepta al programarla y
 * falla el día que tocaba salir, cuando nadie mira.
 */
import { zonedInstant } from "@hermes/shared";
import { abrirAdjunto } from "../frentes/adjuntos.js";
import { PermisoRechazado } from "./registro.js";

const API = "https://api.postiz.com/public/v1";

export interface Canal {
  id: string;
  name: string;
  identifier: string;
  profile?: string;
  disabled?: boolean;
  reconnectSuggested?: boolean;
}
export interface Publicacion {
  id: string;
  content: string;
  publishDate: string;
  state: "QUEUE" | "PUBLISHED" | "ERROR" | "DRAFT";
  releaseURL?: string | null;
  error?: string | null;
  group?: string;
  integration: { id: string; providerIdentifier: string; name: string };
}
export interface Nueva {
  canal: string;
  fecha: string;
  hora: string;
  texto: string;
  titulo?: string;
  imagenes: string[];
  historia: boolean;
  hecha_con_ia: boolean;
}

interface Red {
  nombre: string;
  maxTexto: number;
  pideImagen: boolean;
  ajustes(n: Nueva): Record<string, unknown>;
}
const instagram: Red = {
  nombre: "Instagram",
  maxTexto: 2200,
  pideImagen: true,
  ajustes: (n) => ({ post_type: n.historia ? "story" : "post", made_with_ai: n.hecha_con_ia }),
};
const linkedin: Red = { nombre: "LinkedIn", maxTexto: 3000, pideImagen: false, ajustes: () => ({ post_as_images_carousel: false }) };
const tiktok: Red = {
  nombre: "TikTok",
  maxTexto: 4000,
  pideImagen: true,
  ajustes: (n) => ({
    title: n.titulo ?? "",
    privacy_level: "PUBLIC_TO_EVERYONE",
    duet: true,
    stitch: true,
    comment: true,
    autoAddMusic: "no",
    brand_content_toggle: false,
    brand_organic_toggle: false,
    content_posting_method: "DIRECT_POST",
  }),
};
/** Las redes que Hermes sabe armar. Las demás se dicen, no se intentan. */
const REDES: Record<string, Red> = { instagram, "instagram-standalone": instagram, linkedin, "linkedin-page": linkedin, tiktok, "tiktok-business": tiktok };

export const nombreRed = (id: string) => REDES[id]?.nombre ?? (id === "youtube" ? "YouTube" : id);
export const nombreCanal = (c: Canal) => `${nombreRed(c.identifier)}${c.profile ? ` @${c.profile.replace(/^@/, "")}` : ` ${c.name}`}`;
/** Postiz guarda a veces el texto con etiquetas del editor. */
export const plano = (t: string) => t.replace(/<\/p>\s*<p>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").trim();

/** Por qué no se puede programar, o null. */
export function problema(n: Nueva, c: Canal | undefined, tz: string, ahora = Date.now()): string | null {
  if (!c) return `No hay ningún canal con el id ${n.canal}. Mira los canales primero.`;
  const quien = nombreCanal(c);
  const red = REDES[c.identifier];
  if (c.identifier === "youtube") return "YouTube necesita un video y desde aquí solo se programan imágenes y texto.";
  if (!red) return `Hermes todavía no sabe programar en ${quien}.`;
  if (c.disabled) return `${quien} está desactivado en Postiz: hay que reconectarlo allá.`;
  if (!n.texto.trim() && !n.historia) return `${quien}: falta el texto.`;
  if (n.texto.length > red.maxTexto) return `${quien}: el texto tiene ${n.texto.length} caracteres y el máximo es ${red.maxTexto}.`;
  if (red.pideImagen && !n.imagenes.length) return `${quien} no publica sin imagen.`;
  if (red === tiktok && (!n.titulo?.trim() || n.titulo.length > 90)) return `${quien} necesita un título de hasta 90 caracteres.`;
  if (n.historia && red !== instagram) return `Las historias son solo de Instagram, no de ${quien}.`;
  const cuando = zonedInstant(n.fecha, n.hora, tz).getTime();
  if (Number.isNaN(cuando)) return `${quien}: la fecha ${n.fecha} ${n.hora} no existe.`;
  if (cuando < ahora + 5 * 60_000) return `${quien}: ${n.fecha} ${n.hora} ya pasó o es en menos de cinco minutos.`;
  return null;
}

export function cuerpo(n: Nueva, c: Canal, medios: { id: string; path: string }[], tz: string, borrador: boolean) {
  return {
    type: borrador ? "draft" : "schedule",
    date: zonedInstant(n.fecha, n.hora, tz).toISOString(),
    shortLink: false,
    tags: [],
    posts: [{ integration: { id: c.id }, value: [{ content: n.texto, image: medios }], settings: { __type: c.identifier, ...REDES[c.identifier].ajustes(n) } }],
  };
}

export function crearPostiz(llave: () => string | null, f: typeof fetch = fetch) {
  async function pedir<T>(ruta: string, init: RequestInit = {}): Promise<T> {
    const k = llave();
    if (!k) throw new PermisoRechazado("Falta la llave de Postiz.");
    const res = await f(`${API}${ruta}`, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: k }, signal: init.signal ?? AbortSignal.timeout(60_000) });
    if (res.status === 401 || res.status === 403) throw new PermisoRechazado("Postiz ya no acepta la llave. Cámbiala y vuelve a comprobar.");
    const t = await res.text();
    if (!res.ok) throw new Error(`Postiz respondió ${res.status}. ${t.slice(0, 300)}`.trim());
    return (t ? JSON.parse(t) : null) as T;
  }
  const api = {
    canales: () => pedir<Canal[]>("/integrations"),
    async calendario(desde: Date, hasta: Date): Promise<Publicacion[]> {
      const q = new URLSearchParams({ startDate: desde.toISOString(), endDate: hasta.toISOString() });
      const { posts } = await pedir<{ posts: Publicacion[] }>(`/posts?${q}`);
      return posts.sort((a, b) => a.publishDate.localeCompare(b.publishDate));
    },
    async subir(frente: string, id: string, home?: string): Promise<{ id: string; path: string }> {
      const a = await abrirAdjunto(frente, id, home);
      if (a?.adjunto.tipo !== "imagen") throw new Error(`La imagen ${id} no está en esta conversación.`);
      const form = new FormData();
      form.append("file", new Blob([new Uint8Array(a.bytes)], { type: a.adjunto.mime }), a.adjunto.nombre);
      const r = await pedir<{ id: string; path: string }>("/upload", { method: "POST", body: form });
      return { id: r.id, path: r.path };
    },
    crear: (b: ReturnType<typeof cuerpo>) => pedir<unknown>("/posts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }),
    quitar: (id: string) => pedir<unknown>(`/posts/${encodeURIComponent(id)}`, { method: "DELETE" }),
  };
  return api;
}
export type Postiz = ReturnType<typeof crearPostiz>;
