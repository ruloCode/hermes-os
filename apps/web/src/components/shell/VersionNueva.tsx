"use client";

// Una ventana abierta (la app de Mac pasa días así) sigue con la versión con la
// que cargó. Avisa cuando hay otra; si nadie la mira y no hay nada a medias, se
// actualiza sola. Las respuestas y la cola viven en el agente: recargar no las corta.

import { useEffect, useRef, useState } from "react";
import { useConversationStatus } from "@elevenlabs/react";
import { usePathname } from "next/navigation";
import { useDictation } from "@/state/DictationProvider";
import { useFrentes } from "@/state/FrentesProvider";
import { useLiveMeeting } from "@/state/LiveMeetingProvider";
import { useWorkspace } from "@/state/WorkspaceContext";

const CADA_MS = 60_000;

export function VersionNueva() {
  const [hay, setHay] = useState(false);
  const mia = useRef<string | null>(null);
  const live = useLiveMeeting();
  const d = useDictation();
  const f = useFrentes();
  const ws = useWorkspace();
  const ruta = usePathname();
  const { status } = useConversationStatus();
  const aMedias = live.active || d.estado !== "nada" || status === "connected" || status === "connecting";
  const enChat = ruta === "/" && ws.ui === "agentes" && ws.tab === "consola";
  const sola = useRef(false);
  sola.current = !aMedias && enChat && !Object.values(f.adjuntos).some((l) => l.length);

  useEffect(() => {
    const mirar = async () => {
      const v = await fetch("/api/version", { cache: "no-store", signal: AbortSignal.timeout(8_000) })
        .then((r) => r.json() as Promise<{ version: string | null }>)
        .then((j) => j.version, () => null);
      if (!v) return;
      mia.current ??= v;
      if (v === mia.current) return;
      if (document.visibilityState === "hidden" && sola.current && !document.querySelector("dialog[open], [role=dialog]")) return location.reload();
      setHay(true);
    };
    void mirar();
    const t = setInterval(() => void mirar(), CADA_MS);
    const alVer = () => document.visibilityState === "visible" && void mirar();
    document.addEventListener("visibilitychange", alVer);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", alVer);
    };
  }, []);

  if (!hay || aMedias) return null;
  return (
    <div role="status" className="fixed top-4 right-4 z-40 flex items-center gap-3 rounded-full border border-line-2 bg-panel py-1.5 pr-1.5 pl-4 text-sm text-text shadow-md max-[899px]:top-14">
      Hay una versión nueva
      <button type="button" onClick={() => location.reload()} className="h-9 cursor-pointer rounded-full bg-text px-4 font-medium text-bg transition-opacity hover:opacity-85">
        Actualizar
      </button>
    </div>
  );
}
