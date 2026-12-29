"use client";

// Llevarse lo hablado sin terminar la junta: todo, o solo lo último.

import { useRef, useState } from "react";
import { transcriptText } from "@hermes/shared";
import { copiar } from "@/components/Copiar";
import { Icon } from "@/components/frentes/Icon";
import { Menu } from "@/components/frentes/Menu";
import { Button } from "@/components/ui/Button";
import { useHermesData } from "@/hooks/useHermesData";
import { liveSpeakerName, useLiveMeeting } from "@/state/LiveMeetingProvider";

const RECIENTES = [5, 15];

export function CopiarJunta({ simple = false }: { simple?: boolean }) {
  const live = useLiveMeeting();
  const { projects } = useHermesData();
  const [estado, setEstado] = useState<"listo" | "fallo" | null>(null);
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hay = live.segments.some((s) => s.text.trim());

  const llevar = async (minutos?: number) => {
    // «Los últimos 5» se cuentan desde lo último dicho, no desde el reloj.
    const fin = Math.max(0, ...live.segments.map((s) => Math.max(s.endMs, s.startMs)));
    const texto = transcriptText({
      segments: live.segments,
      nameOf: (l) => (l === live.selfSpeaker && !live.speakerNames[l] ? "Yo" : liveSpeakerName(l, live.speakerNames, live.speakerOrder)),
      title: live.title || (live.isClass ? "Clase de inglés" : "Junta en vivo"),
      project: live.isClass ? null : (projects.find((p) => p.slug === live.project)?.name ?? live.project),
      date: live.startedAt ? new Date(live.startedAt).toLocaleString("es-CO", { dateStyle: "long", timeStyle: "short" }) : null,
      sinceMs: minutos ? Math.max(0, fin - minutos * 60_000) : 0,
    });
    setEstado(texto && (await copiar(texto)) ? "listo" : "fallo");
    if (reloj.current) clearTimeout(reloj.current);
    reloj.current = setTimeout(() => setEstado(null), 2_000);
  };

  const etiqueta = estado === "listo" ? "Copiado" : estado === "fallo" ? "No se pudo copiar" : simple ? "Copiar la transcripción" : "Copiar hasta ahora";
  return (
    <span className="flex shrink-0 items-center">
      <span role="status" className="sr-only">
        {estado ? etiqueta : ""}
      </span>
      <Button variant={simple ? "secondary" : "ghost"} disabled={!hay} onClick={() => void llevar()} title="Copia toda la transcripción hasta este momento. La junta sigue." icon={<Icon name={estado === "listo" ? "bien" : "copiar"} size={14} />}>
        {etiqueta}
      </Button>
      {!simple && hay && (
        <Menu
          etiqueta="Copiar solo una parte"
          abre="abajo"
          lado="derecha"
          clase="grid h-7 w-6 cursor-pointer place-items-center rounded-sm text-text-dim transition-colors hover:bg-hover hover:text-text"
          boton={<Icon name="abajo" size={14} />}
          opciones={[
            { id: "todo", texto: "Todo hasta ahora", onClick: () => void llevar() },
            ...RECIENTES.map((n) => ({ id: String(n), texto: `Los últimos ${n} minutos`, onClick: () => void llevar(n) })),
          ]}
        />
      )}
    </span>
  );
}
