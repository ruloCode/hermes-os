"use client";

// Cliente de la nube (/nube). UN poll para toda la app: la barra (si hay algo
// corriendo) y la vista leen lo mismo. Rápido solo con una tarea abierta.

import { useSyncExternalStore } from "react";
import { tareaAbierta, type NubeVista } from "@hermes/shared";
import { EN_NUBE, hermesFetch, hermesPost } from "./hermes";

export { EN_NUBE };

type Foto = { estado: "cargando" } | { estado: "sin_agente"; previa?: NubeVista } | { estado: "lista"; vista: NubeVista };

const RAPIDO_MS = 3000;
const LENTO_MS = 45_000;
const VISTA_MS = 15_000;
let foto: Foto = { estado: "cargando" };
let timer: ReturnType<typeof setTimeout> | null = null;
let mirando = false;
const oyentes = new Set<() => void>();

function poner(f: Foto) {
  foto = f;
  for (const o of oyentes) o();
}

function programar() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!oyentes.size) return;
  const v = foto.estado === "lista" ? foto.vista : null;
  const abierta = !!v?.ok && v.configurada && v.tareas.some((t) => tareaAbierta(t) || t.pr?.estado === "enviando");
  timer = setTimeout(() => (document.visibilityState === "visible" ? void refrescarNube() : programar()), abierta ? RAPIDO_MS : mirando ? VISTA_MS : LENTO_MS);
}

export async function refrescarNube(): Promise<void> {
  try {
    const res = await hermesFetch("/nube");
    // 404 = un agente anterior: esa máquina no tiene nube.
    if (res.status === 404) poner({ estado: "lista", vista: { ok: true, configurada: false } });
    else if (!res.ok) throw new Error();
    else poner({ estado: "lista", vista: (await res.json()) as NubeVista });
  } catch {
    poner({ estado: "sin_agente", previa: foto.estado === "lista" ? foto.vista : undefined });
  }
  programar();
}

const alVolver = () => document.visibilityState === "visible" && void refrescarNube();

function suscribir(o: () => void) {
  oyentes.add(o);
  if (oyentes.size === 1) {
    void refrescarNube();
    document.addEventListener("visibilitychange", alVolver);
  }
  return () => {
    oyentes.delete(o);
    if (!oyentes.size) {
      programar();
      document.removeEventListener("visibilitychange", alVolver);
    }
  };
}

const SERVIDOR: Foto = { estado: "cargando" };
export const useNube = (): Foto => useSyncExternalStore(suscribir, () => foto, () => SERVIDOR);

/** La vista abierta pide más seguido que la barra. */
export function mirarNube(si: boolean) {
  mirando = si;
  if (si) void refrescarNube();
}

type Respuesta = { ok: true; id?: string } | { ok: false; error: string };
async function mandar(ruta: string, cuerpo?: unknown): Promise<Respuesta> {
  try {
    const r = await hermesPost<Respuesta>(ruta, cuerpo);
    await refrescarNube();
    return r;
  } catch {
    return { ok: false, error: "El agente no responde." };
  }
}
export const pedirANube = (repo: string, pedido: string) => mandar("/nube/tareas", { repo, pedido });
export const seguirEnNube = (id: string, pedido: string) => mandar(`/nube/tareas/${encodeURIComponent(id)}/seguir`, { pedido });
export const entregarDeNube = (id: string, titulo: string, texto: string) => mandar(`/nube/tareas/${encodeURIComponent(id)}/entregar`, { titulo, texto });
export const detenerEnNube = (id: string) => mandar(`/nube/tareas/${encodeURIComponent(id)}/detener`);
