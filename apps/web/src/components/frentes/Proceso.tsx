"use client";

// Cómo llegó a la respuesta: el resumen de lo que pensó y cada paso, en el orden
// en que ocurrió. Abierto mientras piensa; al empezar a responder se pliega.

import { useEffect, useState } from "react";
import type { PasoProceso } from "@hermes/shared";
import { StepIcon, shortTarget, verbOf } from "@/components/AgentSteps";
import { Markdown } from "@/components/Markdown";
import { plural } from "@/lib/fechas";
import { Icon } from "./Icon";

const tiempo = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`);

function useTranscurrido(desde: string | undefined, vivo: boolean): number {
  const [s, setS] = useState(0);
  useEffect(() => {
    if (!vivo || !desde) return;
    const contar = () => setS(Math.max(0, Math.round((Date.now() - Date.parse(desde)) / 1000)));
    contar();
    const t = setInterval(contar, 1_000);
    return () => clearInterval(t);
  }, [desde, vivo]);
  return s;
}

export function Proceso({
  pasos,
  vivo = false,
  respondio = true,
  desde,
  segundos,
  project,
}: {
  pasos: PasoProceso[];
  vivo?: boolean;
  respondio?: boolean;
  desde?: string;
  segundos?: number;
  project?: string;
}) {
  // Lo que elija el dueño manda sobre abrir y plegar solo.
  const [elegido, setElegido] = useState<boolean | null>(null);
  const van = useTranscurrido(desde, vivo);
  const abierto = elegido ?? (vivo && !respondio);
  const herramientas = pasos.filter((p) => p.t === "paso").length;
  const ultimo = pasos.at(-1);
  if (!vivo && !pasos.length) return null;

  const titulo = vivo
    ? `${ultimo?.t === "paso" ? "Trabajando" : respondio ? "Respondiendo" : "Pensando"}${van >= 3 ? `, ${tiempo(van)}` : "…"}`
    : [segundos ? `Trabajó ${tiempo(segundos)}` : "Cómo lo resolvió", herramientas ? plural(herramientas, "paso", "pasos") : null].filter(Boolean).join(", ");

  return (
    <div>
      <button
        type="button"
        onClick={() => setElegido(!abierto)}
        disabled={!pasos.length}
        aria-expanded={abierto && pasos.length > 0}
        className="-ml-1.5 flex h-9 cursor-pointer items-center gap-1.5 rounded-sm px-1.5 text-sm text-text-dim transition-colors enabled:hover:bg-hover enabled:hover:text-text disabled:cursor-default"
      >
        <span className={vivo ? "pulse-dot" : ""}>{titulo}</span>
        {pasos.length > 0 && (
          <span aria-hidden className={`transition-transform ${abierto ? "rotate-90" : ""}`}>
            <Icon name="sigue" size={14} />
          </span>
        )}
      </button>
      {abierto && pasos.length > 0 && (
        <ol aria-label="Razonamiento y pasos" className="mt-1 flex flex-col gap-2 border-l border-line-2 pl-4">
          {pasos.map((p, i) =>
            p.t === "idea" ? (
              <li key={i} className="text-sm leading-relaxed text-text-dim [overflow-wrap:anywhere] [&_.md-p]:my-1 [&_li]:text-sm [&_p]:text-sm [&_strong]:font-medium [&_strong]:text-text">
                <Markdown source={p.texto} project={project} />
              </li>
            ) : (
              <li key={i} className={`flex min-w-0 items-baseline gap-2 text-sm ${vivo && i === pasos.length - 1 ? "text-text" : "text-text-dim"}`}>
                <StepIcon name={p.name} />
                <span className="shrink-0">{vivo && i === pasos.length - 1 && p.name.endsWith("crear_imagen") ? "Creando la imagen" : verbOf(p.name)}</span>
                {p.target && <span className="min-w-0 truncate font-mono text-xs text-text-dim">{shortTarget(p.target)}</span>}
              </li>
            ),
          )}
        </ol>
      )}
    </div>
  );
}
