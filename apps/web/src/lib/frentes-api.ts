// Cliente de los frentes (`/frentes*`): barra, conversación, ficha y dictado.

import type { Adjunto, Correccion, EstadoTurno, EventoTurno, MensajeEnCola, FrenteFicha, FrenteMessage, FrenteResumen, FrenteSpec, MeetingSummary, Pendiente, CambioPendiente, RepoState } from "@hermes/shared";
import { hermesFetch, hermesGet, hermesPatch, hermesPost, sseUrl } from "./hermes";

export interface JuntaFila extends MeetingSummary {
  frente: string;
  specs: { total: number; porRevisar: number };
}

export interface DictadoFinal {
  literal: string;
  texto: string;
  correcciones: Correccion[];
  fuente: "audio" | "vivo";
  aviso?: string;
}

export interface SpecDetalle {
  spec: FrenteSpec;
  docs: { nombre: string; md: string }[];
}

const at = (id: string, rest = "") => `/frentes/${encodeURIComponent(id)}${rest}`;

export const getFrentes = () => hermesGet<FrenteResumen[]>("/frentes");
export const getFicha = (id: string) => hermesGet<FrenteFicha>(at(id));
export const getMessages = (id: string) => hermesGet<FrenteMessage[]>(at(id, "/messages"));
export const syncRepos = (id: string) => hermesPost<RepoState[]>(at(id, "/sync"));
export const getJuntas = (fresh = false) => hermesGet<JuntaFila[]>(`/frentes/juntas${fresh ? "?fresh=1" : ""}`);
/** Las specs del agente y las juntas que ya se convirtieron (o van en camino). */
export const getSpecs = (id: string) => hermesGet<{ specs: FrenteSpec[]; juntas: string[] }>(at(id, "/specs"));
export const getSpec = (id: string, spec: string) => hermesGet<SpecDetalle>(at(id, `/specs/${encodeURIComponent(spec)}`));

export type AccionSpec = "aprobar" | "implementar" | "subir" | "descartar" | "cambiar";
export const decidirSpec = (id: string, spec: string, accion: AccionSpec, texto?: string) =>
  hermesPost<{ ok: true; spec: FrenteSpec } | { ok: false; error: string }>(at(id, `/specs/${encodeURIComponent(spec)}/${accion}`), { texto });
export const sacarSpecs = (id: string, project: string, meetingId: string) =>
  hermesPost<{ ok: boolean; encolada: boolean }>(at(id, `/juntas/${encodeURIComponent(project)}/${encodeURIComponent(meetingId)}/specs`));
export const deshacerNota = (id: string, undoId: string) => hermesPost<{ ok: boolean; error?: string }>(at(id, `/nota/${encodeURIComponent(undoId)}/deshacer`));

export const getPendientes = (id: string) => hermesGet<{ hoy: string; lista: Pendiente[] }>(at(id, "/pendientes"));
export const addPendiente = (id: string, p: CambioPendiente) => hermesPost<Pendiente>(at(id, "/pendientes"), p);
export const editPendiente = (id: string, pid: string, p: CambioPendiente) => hermesPatch<Pendiente>(at(id, `/pendientes/${encodeURIComponent(pid)}`), p);

export function editVocabulario(id: string, change: { agregar?: string; quitar?: string; devolver?: Correccion }) {
  return hermesPost<{ ok: boolean; vocabulario: string[] }>(at(id, "/vocabulario"), change);
}

export interface ModelosChat {
  /** El que corre si no se elige ninguno. */
  auto: string;
  opciones: { id: string; label: string; note: string }[];
}
export const getModelos = () => hermesGet<ModelosChat>("/frentes/modelos");

/** Lo que llega por el canal de turnos: la foto de todos al conectar y luego cada evento. */
export type AvisoTurno = { todos: Record<string, EstadoTurno> } | { frente: string; ev: EventoTurno } | { latido: true };
export const urlTurnos = () => sseUrl("/frentes/turnos/eventos");

/** Devuelve el motivo si no salió. El `id` evita que un reintento lo ejecute dos veces. */
export async function enviarMensaje(frente: string, m: { id: string; texto: string; adjuntos: string[]; modelo?: string }): Promise<string | null> {
  const mandar = async () => {
    const res = await hermesFetch(at(frente, "/mensajes"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(m),
      signal: AbortSignal.timeout(15_000),
    });
    const j = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    return j?.ok ? null : (j?.error ?? `El agente respondió ${res.status}.`);
  };
  try {
    return await mandar();
  } catch {
    // La red pudo cortarse con el mensaje ya recibido: con el mismo id, repetir es seguro.
    return mandar().catch(() => "El agente no contesta.");
  }
}
const orden = (frente: string, ruta: string) => hermesPost<{ ok: boolean }>(at(frente, ruta)).then((r) => r.ok, () => false);
export const detenerTurno = (frente: string) => orden(frente, "/turno/detener");
export const reintentarTurno = (frente: string) => orden(frente, "/turno/reintentar");
export const seguirCola = (frente: string) => orden(frente, "/cola/seguir");
export const adelantarEnCola = (frente: string, id: string) => orden(frente, `/cola/${id}/ya`);
export async function quitarDeCola(frente: string, id: string): Promise<MensajeEnCola | null> {
  const res = await hermesFetch(at(frente, `/cola/${id}`), { method: "DELETE" }).catch(() => null);
  return ((await res?.json().catch(() => null)) as { mensaje?: MensajeEnCola } | null)?.mensaje ?? null;
}

/** Dirección con la llave en la URL: <img> no puede mandar cabeceras. */
export const urlAdjunto = (frente: string, id: string) => sseUrl(at(frente, `/adjuntos/${id}`));

export const urlDescarga = (frente: string, id: string) => {
  const u = urlAdjunto(frente, id);
  return `${u}${u.includes("?") ? "&" : "?"}descargar=1`;
};

export async function subirAdjunto(frente: string, file: File): Promise<Adjunto> {
  const form = new FormData();
  form.append("archivo", file, file.name);
  let res: Response;
  try {
    res = await hermesFetch(at(frente, "/adjuntos"), { method: "POST", body: form });
  } catch {
    throw new Error("El agente no contesta.");
  }
  const j = (await res.json().catch(() => null)) as { ok: boolean; adjunto?: Adjunto; error?: string } | null;
  if (!j?.ok || !j.adjunto) throw new Error(j?.error ?? `El agente respondió ${res.status}.`);
  return j.adjunto;
}

export const borrarAdjunto = (frente: string, id: string) => hermesFetch(at(frente, `/adjuntos/${id}`), { method: "DELETE" }).catch(() => undefined);

/** Texto final de un dictado: la grabación (si hay) y lo que se vio al hablar. */
export async function finishDictado(id: string, audio: Blob | null, vivo: string): Promise<DictadoFinal> {
  const form = new FormData();
  if (audio) form.append("audio", audio, "dictado.webm");
  form.append("vivo", vivo);
  const res = await hermesFetch(at(id, "/dictate"), { method: "POST", body: form });
  if (res.status === 413) throw new Error("El dictado es demasiado largo para procesarlo de una vez.");
  if (!res.ok) throw new Error(`El agente respondió ${res.status}.`);
  const data = (await res.json()) as ({ ok: true } & DictadoFinal) | { ok: false; error: string };
  if (!data.ok) throw new Error(data.error);
  return data;
}
