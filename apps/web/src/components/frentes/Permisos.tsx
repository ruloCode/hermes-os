"use client";

// Un agente quiere cambiar algo en una app conectada: se ve entero lo que va a
// enviar y no pasa nada hasta que el dueño contesta.

import { useEffect, useRef, useState } from "react";
import type { PermisoPendiente } from "@hermes/shared";
import { usePermisos } from "@/lib/conectores";

export function Permisos({ frente, activo }: { frente: string; activo: boolean }) {
  const { lista, responder } = usePermisos(frente, activo);
  return lista.map((p) => <Permiso key={p.id} p={p} responder={responder} />);
}

function Permiso({ p, responder }: { p: PermisoPendiente; responder: (id: string, permitir: boolean) => Promise<string | null> }) {
  const caja = useRef<HTMLElement>(null);
  // El turno está detenido esperando esto: se trae a la vista aunque estés leyendo arriba.
  useEffect(() => {
    void caja.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const contestar = async (permitir: boolean) => {
    setOcupado(true);
    setFallo(await responder(p.id, permitir));
    setOcupado(false);
  };
  const boton = "h-11 cursor-pointer rounded-full px-5 text-sm font-medium transition-opacity hover:opacity-85 disabled:opacity-50";
  return (
    <section ref={caja} role="alert" aria-label={`Permiso para ${p.app}`} className="scroll-my-4 rounded-xl border border-line-2 bg-panel p-4">
      <h3 className="text-md font-semibold text-text">¿Permites este cambio en {p.app}?</h3>
      <p className="mt-1 text-sm text-text-dim">
        {p.herramienta}
        {p.descripcion && `. ${p.descripcion}`}
      </p>
      {p.datos && (
        <pre tabIndex={0} aria-label="Lo que se va a enviar" className="mt-3 max-h-64 overflow-auto rounded-md bg-panel-2 p-3 font-mono text-sm leading-relaxed whitespace-pre-wrap text-text [overflow-wrap:anywhere]">
          {p.datos}
        </pre>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" disabled={ocupado} onClick={() => void contestar(true)} className={`${boton} bg-text text-bg`}>
          Permitir
        </button>
        <button type="button" disabled={ocupado} onClick={() => void contestar(false)} className={`${boton} border border-line-2 text-text`}>
          No permitir
        </button>
        {fallo && <p className="text-sm text-red">{fallo}</p>}
      </div>
    </section>
  );
}
