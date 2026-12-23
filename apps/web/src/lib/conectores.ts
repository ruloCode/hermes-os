"use client";

// Estado de los conectores, compartido por la ventana de Ajustes y el aviso de
// la barra. El agente prueba con freno: pedir la lista seguido no cuesta.

import { useEffect, useSyncExternalStore } from "react";
import type { ConectorView } from "@hermes/shared";
import { getHermesUrl, hermesFetch } from "./hermes";

export interface EstadoConectores {
  /** null = todavía no contesta. */
  lista: ConectorView[] | null;
  error: string | null;
  /** Por qué no terminó la última autorización de Google. */
  errorGoogle: string | null;
}

const INICIAL: EstadoConectores = { lista: null, error: null, errorGoogle: null };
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
    const j = (await res.json()) as { conectores: ConectorView[]; errorGoogle: string | null };
    poner({ lista: j.conectores, error: null, errorGoogle: j.errorGoogle });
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

async function post<T>(path: string): Promise<T & { ok: boolean; error?: string }> {
  try {
    const res = await hermesFetch(path, { method: "POST", signal: AbortSignal.timeout(20_000) });
    return (await res.json()) as T & { ok: boolean; error?: string };
  } catch {
    return { ok: false, error: "El agente no contesta." } as T & { ok: boolean; error?: string };
  }
}

export async function comprobarConector(id: string): Promise<void> {
  await post(`/conectores/${id}/comprobar`);
  await refrescarConectores();
}

/** Google devuelve al navegador a «localhost»: solo sirve en la máquina del agente. */
export function agenteEnEstaMaquina(): boolean {
  try {
    return ["localhost", "127.0.0.1"].includes(new URL(getHermesUrl()).hostname);
  } catch {
    return false;
  }
}

/** Abre Google en otra pestaña. Devuelve el motivo si no se pudo. */
export async function autorizarGoogle(): Promise<string | null> {
  // La pestaña se abre con el clic; si se espera a la respuesta, el navegador la bloquea.
  const pestana = window.open("", "_blank");
  const r = await post<{ url?: string }>("/conectores/google/autorizar");
  if (!r.ok || !r.url) {
    pestana?.close();
    return r.error ?? "No se pudo empezar.";
  }
  if (!pestana) return "El navegador bloqueó la pestaña de Google. Permite las ventanas emergentes y vuelve a intentarlo.";
  pestana.opener = null;
  pestana.location.href = r.url;
  await refrescarConectores();
  return null;
}
