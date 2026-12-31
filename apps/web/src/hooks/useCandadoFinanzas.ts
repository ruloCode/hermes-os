"use client";

// ¿La clave del agente de finanzas cierra también esta pantalla? Lo decide el
// agente (GET /candado); aquí solo se sabe si hay que pedirla.

import { useEffect, useSyncExternalStore } from "react";
import { oirPase, paseActual } from "@/lib/candado";
import { estadoCandado } from "@/lib/candado-api";

/** null = todavía no se sabe. */
let conCandado: boolean | null = null;
let ultima = 0;
const oyentes = new Set<() => void>();
const oir = (f: () => void) => {
  oyentes.add(f);
  return () => void oyentes.delete(f);
};
async function mirar(): Promise<void> {
  if (Date.now() - ultima < 5_000) return;
  ultima = Date.now();
  const e = await estadoCandado().catch(() => null);
  if (!e || conCandado === !!e.finanzas) return;
  conCandado = !!e.finanzas;
  for (const f of oyentes) f();
}

export type CandadoFinanzas = "mirando" | "sin" | "cerrado" | "abierto";

export function useCandadoFinanzas(): CandadoFinanzas {
  const hay = useSyncExternalStore(oir, () => conCandado, () => null);
  const pase = useSyncExternalStore(oirPase, paseActual, () => null);
  useEffect(() => {
    void mirar();
    const t = setInterval(() => void mirar(), conCandado === null ? 6_000 : 60_000);
    return () => clearInterval(t);
  }, [hay]);
  return hay === null ? "mirando" : !hay ? "sin" : pase ? "abierto" : "cerrado";
}
