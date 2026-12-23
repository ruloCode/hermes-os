"use client";

// Estado de los conectores, compartido por la ventana de Ajustes y el aviso de
// la barra. El agente prueba con freno: pedir la lista seguido no cuesta.

import { useEffect, useState, useSyncExternalStore } from "react";
import type { ConectorDetalle, ConectorView, PermisoPendiente } from "@hermes/shared";
import { getHermesUrl, hermesFetch } from "./hermes";

export interface EstadoConectores {
  /** null = todavía no contesta. */
  lista: ConectorView[] | null;
  error: string | null;
}

const INICIAL: EstadoConectores = { lista: null, error: null };
let estado = INICIAL;
const oyentes = new Set<() => void>();
const poner = (e: EstadoConectores) => {
  estado = e;
  oyentes.forEach((f) => f());
};

export async function refrescarConectores(): Promise<void> {
  try {
    const res = await hermesFetch("/conectores", { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return poner({ ...estado, error: `El agente respondió ${res.status}.` });
    const j = (await res.json()) as { conectores: ConectorView[] };
    poner({ lista: j.conectores, error: null });
  } catch {
    poner({ ...estado, error: "El agente no contesta." });
  }
}

export function useConectores(cadaMs: number): EstadoConectores {
  useEffect(() => {
    void refrescarConectores();
    const t = setInterval(() => void refrescarConectores(), cadaMs);
    return () => clearInterval(t);
  }, [cadaMs]);
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
    () => estado,
    () => INICIAL,
  );
}

async function post<T = object>(path: string, body?: unknown): Promise<T & { ok: boolean; error?: string }> {
  try {
    const res = await hermesFetch(path, {
      method: "POST",
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(30_000),
    });
    return (await res.json()) as T & { ok: boolean; error?: string };
  } catch {
    return { ok: false, error: "El agente no contesta." } as T & { ok: boolean; error?: string };
  }
}

export async function comprobarConector(id: string): Promise<void> {
  await post(`/conectores/${id}/comprobar`);
  await refrescarConectores();
}

export async function detalleConector(id: string): Promise<ConectorDetalle | null> {
  try {
    const res = await hermesFetch(`/conectores/${id}`, { signal: AbortSignal.timeout(20_000) });
    return res.ok ? ((await res.json()) as ConectorDetalle) : null;
  } catch {
    return null;
  }
}

/** El servicio devuelve al navegador a «localhost»: solo sirve en la máquina del agente. */
export function agenteEnEstaMaquina(): boolean {
  try {
    return ["localhost", "127.0.0.1"].includes(new URL(getHermesUrl()).hostname);
  } catch {
    return false;
  }
}

/** Abre el servicio en otra pestaña para dar el permiso. Devuelve el motivo si no se pudo. */
export async function conectar(c: Pick<ConectorView, "id" | "nombre">, frente?: string): Promise<string | null> {
  // La pestaña se abre con el clic; si se espera a la respuesta, el navegador la bloquea.
  const pestana = window.open("", "_blank");
  if (!pestana) return "El navegador bloqueó la pestaña. Permite las ventanas emergentes y vuelve a intentarlo.";
  const r = await post<{ url?: string }>(`/conectores/${c.id}/conectar`, { frente });
  if (!r.ok || !r.url || !/^https?:\/\//.test(r.url)) {
    pestana.close();
    return r.error ?? `No se pudo empezar con ${c.nombre}.`;
  }
  pestana.opener = null;
  pestana.location.href = r.url;
  await refrescarConectores();
  return null;
}

/** Cada cambio devuelve el motivo si falló. */
async function cambiar(path: string, body?: unknown): Promise<string | null> {
  const r = await post(path, body);
  await refrescarConectores();
  return r.ok ? null : (r.error ?? "No se pudo guardar.");
}
export const desconectar = (id: string) => cambiar(`/conectores/${id}/desconectar`);
export const elegirAgentes = (id: string, agentes: string[]) => cambiar(`/conectores/${id}/agentes`, { agentes });

/** Los cambios que el agente quiere hacer y esperan un sí, mientras responde. */
export function usePermisos(frente: string, activo: boolean): { lista: PermisoPendiente[]; responder: (id: string, permitir: boolean) => Promise<string | null> } {
  const [lista, setLista] = useState<PermisoPendiente[]>([]);
  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    const mirar = async () => {
      try {
        const res = await hermesFetch(`/permisos?frente=${encodeURIComponent(frente)}`, { signal: AbortSignal.timeout(5_000) });
        const j = (await res.json()) as { permisos?: PermisoPendiente[] };
        if (vivo && res.ok) setLista(j.permisos ?? []);
      } catch {
        /* se vuelve a mirar enseguida */
      }
    };
    void mirar();
    const t = setInterval(() => void mirar(), 1_500);
    return () => {
      vivo = false;
      clearInterval(t);
      setLista([]);
    };
  }, [frente, activo]);
  const responder = async (id: string, permitir: boolean) => {
    const r = await post(`/permisos/${id}`, { permitir });
    if (r.ok) setLista((l) => l.filter((p) => p.id !== id));
    return r.ok ? null : (r.error ?? "No se pudo responder.");
  };
  return { lista, responder };
}
