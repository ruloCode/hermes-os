"use client";

// Lo que comparten la barra, la conversación y la vista Juntas: los diálogos
// (empezar / agregar), el acta abierta y la junta que se está procesando.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { getMeetingJob, uploadMeeting } from "@/lib/hermes";
import { useFrentes } from "./FrentesProvider";
import { useLiveMeeting } from "./LiveMeetingProvider";
import { useWorkspace } from "./WorkspaceContext";

export interface JuntaRef {
  project: string;
  id: string;
}

type Dialogo = { kind: "empezar"; delAgente: boolean } | { kind: "agregar"; texto: string } | null;
type Proceso = { estado: "corriendo" } | { estado: "error"; error: string } | null;

interface Juntas {
  dialogo: Dialogo;
  /** Abre el diálogo, o lleva a la junta si ya hay una en vivo. */
  /** `delAgente`: es una junta del agente abierto; el calendario no la cambia de proyecto. */
  empezar: (delAgente?: boolean) => void;
  agregar: (texto?: string) => void;
  cerrar: () => void;
  enVivo: boolean;
  abierta: JuntaRef | null;
  abrir: (ref: JuntaRef | null) => void;
  proceso: Proceso;
  /** Audio o transcripción → acta. Rechaza si no se pudo subir. */
  subir: (input: Parameters<typeof uploadMeeting>[0]) => Promise<void>;
  limpiarProceso: () => void;
}

const Ctx = createContext<Juntas | null>(null);

export function JuntasProvider({ children }: { children: React.ReactNode }) {
  const ws = useWorkspace();
  const live = useLiveMeeting();
  const { refresh } = useFrentes();
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [abierta, setAbierta] = useState<JuntaRef | null>(null);
  const [proceso, setProceso] = useState<Proceso>(null);
  const [jobs, setJobs] = useState<string[]>([]);
  const fallas = useRef(new Map<string, number>());
  const enVivo = live.active && !live.isClass;

  // Terminó la junta en vivo: se abre su acta. Las clases son de /ingles.
  const { result, consumeResult } = live;
  useEffect(() => {
    if (ws.ui !== "agentes" || !result || result.englishSessionId) return;
    setAbierta({ project: result.project, id: result.meetingId });
    consumeResult();
    refresh();
  }, [ws.ui, result, consumeResult, refresh]);

  useEffect(() => {
    if (!jobs.length) return;
    const t = setInterval(async () => {
      for (const id of jobs) {
        const job = await getMeetingJob(id);
        if (job?.status === "running") {
          fallas.current.delete(id);
          continue;
        }
        if (!job) {
          const n = (fallas.current.get(id) ?? 0) + 1;
          fallas.current.set(id, n);
          if (n < 6) continue; // red o reinicio del agente: se insiste
        }
        setJobs((l) => l.filter((x) => x !== id));
        if (job?.status === "done") {
          setProceso(null);
          refresh();
        } else {
          setProceso({ estado: "error", error: job?.error ?? "Se perdió el rastro de la junta. Mira en Juntas en un momento." });
        }
      }
    }, 2500);
    return () => clearInterval(t);
  }, [jobs, refresh]);

  const subir = useCallback(async (input: Parameters<typeof uploadMeeting>[0]) => {
    const { meeting_job_id } = await uploadMeeting(input);
    setProceso({ estado: "corriendo" });
    setJobs((l) => [...l, meeting_job_id]);
  }, []);

  const value = useMemo<Juntas>(
    () => ({
      dialogo,
      empezar: (delAgente = false) => (live.active ? ws.showPanel("reuniones") : setDialogo({ kind: "empezar", delAgente })),
      agregar: (texto = "") => setDialogo({ kind: "agregar", texto }),
      cerrar: () => setDialogo(null),
      enVivo,
      abierta,
      abrir: (ref) => {
        setAbierta(ref);
        if (ref) ws.showPanel("reuniones");
      },
      proceso,
      subir,
      limpiarProceso: () => setProceso(null),
    }),
    [dialogo, enVivo, abierta, proceso, subir, live.active, ws],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useJuntas(): Juntas {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useJuntas requiere <JuntasProvider> en el árbol");
  return ctx;
}
