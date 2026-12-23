"use client";

// Conectores: primero lo que necesita algo del dueño, después lo que funciona.
// Aquí no se conoce ningún servicio en particular: todo lo dice el agente.

import { useState } from "react";
import type { ConectorView } from "@hermes/shared";
import { Icon } from "@/components/frentes/Icon";
import { PanelState } from "@/components/ui/PanelState";
import { agenteEnEstaMaquina, autorizarGoogle, comprobarConector, refrescarConectores, useConectores } from "@/lib/conectores";
import { hace } from "@/lib/fechas";

const GRUPOS: { estado: ConectorView["estado"]; titulo: string }[] = [
  { estado: "atencion", titulo: "Necesita algo de ti" },
  { estado: "bien", titulo: "Conectados" },
  { estado: "caido", titulo: "No responden ahora" },
  { estado: "sin-configurar", titulo: "Disponibles" },
];

export function Conectores() {
  const [abierto, setAbierto] = useState<string | null>(null);
  // Mientras se autoriza en Google se mira seguido; el agente es quien se entera.
  const [rapido, setRapido] = useState(false);
  const { lista, error, errorGoogle } = useConectores(rapido ? 2_000 : 60_000);
  const autorizando = lista?.some((c) => c.autorizando) ?? false;
  if (autorizando !== rapido) setRapido(autorizando);

  if (!lista) {
    return error ? (
      <div className="-mx-2">
        <PanelState compact kind="error" title="No se pudieron consultar los conectores" hint={error} retry={() => void refrescarConectores()} />
      </div>
    ) : (
      <PanelState kind="loading" title="Comprobando los conectores" />
    );
  }

  const c = lista.find((x) => x.id === abierto);
  if (c) return <Detalle c={c} errorGoogle={errorGoogle} volver={() => setAbierto(null)} />;

  return (
    <div className="flex flex-col gap-8">
      {error && <p className="text-sm text-red">{error} Esto es lo último que se supo.</p>}
      {GRUPOS.map((g) => {
        const suyos = lista.filter((x) => x.estado === g.estado);
        if (!suyos.length) return null;
        return (
          <section key={g.estado} aria-label={g.titulo}>
            <h3 className="text-sm text-text-dim">{g.titulo}</h3>
            <ul className="mt-1 divide-y divide-line">
              {suyos.map((x) => (
                <li key={x.id} className="py-1">
                  <div className="flex min-h-16 items-center gap-4 max-[699px]:flex-wrap max-[699px]:py-2">
                    <button type="button" onClick={() => setAbierto(x.id)} className="group flex min-w-0 flex-1 cursor-pointer items-center gap-4 self-stretch text-left max-[699px]:basis-full">
                      <span className="min-w-0 flex-1">
                        <span className="block text-md font-medium text-text">{x.nombre}</span>
                        <span className="mt-0.5 block text-sm text-text-dim">{x.estado === "bien" ? x.resumen : (x.detalle ?? x.resumen)}</span>
                      </span>
                      <span className="text-text-faint transition-colors group-hover:text-text">
                        <Icon name="sigue" size={16} />
                      </span>
                    </button>
                    {x.conectar === "google" && x.estado !== "bien" && <BotonGoogle c={x} error={errorGoogle} />}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function BotonGoogle({ c, error }: { c: ConectorView; error: string | null }) {
  const [fallo, setFallo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  if (!agenteEnEstaMaquina()) {
    return <p className="max-w-[220px] text-sm text-text-dim">Para conectarlo, abre Hermes en la computadora donde corre.</p>;
  }
  const motivo = fallo ?? (c.autorizando ? null : error);
  const primario = c.estado !== "bien";
  return (
    <div className="flex flex-col items-end gap-1.5 max-[699px]:items-start">
      <button
        type="button"
        disabled={ocupado}
        onClick={async () => {
          setOcupado(true);
          setFallo(await autorizarGoogle());
          setOcupado(false);
        }}
        className={`h-11 shrink-0 cursor-pointer rounded-full px-5 text-sm font-medium transition-opacity hover:opacity-85 disabled:opacity-50 ${
          primario ? "bg-text text-bg" : "border border-line-2 text-text"
        }`}
      >
        {c.autorizando ? "Abrir Google otra vez" : c.estado === "sin-configurar" ? "Conectar" : c.estado === "bien" ? "Cambiar de cuenta" : "Reconectar"}
      </button>
      {c.autorizando && <p role="status" className="text-sm text-text-dim">Esperando a que autorices…</p>}
      {motivo && <p role="alert" className="max-w-[260px] text-sm text-red">{motivo}</p>}
    </div>
  );
}

function Detalle({ c, errorGoogle, volver }: { c: ConectorView; errorGoogle: string | null; volver: () => void }) {
  const [ocupado, setOcupado] = useState(false);
  const frase = {
    bien: "Funciona.",
    atencion: c.detalle ?? "El servicio rechazó el permiso.",
    caido: c.detalle ?? "No responde.",
    "sin-configurar": c.detalle ?? "Falta configurarlo.",
  }[c.estado];
  return (
    <div>
      <button type="button" autoFocus onClick={volver} className="-mt-2 -ml-2 flex h-11 cursor-pointer items-center gap-1 rounded-sm px-2 text-sm text-text-dim transition-colors hover:text-text">
        <Icon name="volver" size={16} />
        Todos los conectores
      </button>
      <h3 className="mt-2 text-lg font-semibold text-text">{c.nombre}</h3>
      <p className="mt-1 text-sm text-text-dim">
        {frase}
        {c.comprobado && ` Se comprobó ${hace(c.comprobado)}.`}
      </p>
      {c.estado === "bien" && c.detalle && <p className="mt-1 text-sm text-text-dim">{c.detalle}</p>}

      <h4 className="mt-10 text-md font-semibold text-text">Qué puede hacer</h4>
      <ul className="mt-2 divide-y divide-line">
        {c.puede.map((p) => (
          <li key={p.texto} className="flex min-h-14 items-center gap-4 text-sm text-text">
            <span className="flex-1">{p.texto}</span>
            <span className="text-text-dim">{p.escribe ? "Hace cambios" : "Solo lee"}</span>
          </li>
        ))}
      </ul>

      <div className="mt-8 flex flex-wrap items-start gap-3">
        {c.conectar === "google" && <BotonGoogle c={c} error={errorGoogle} />}
        {c.estado !== "sin-configurar" && (
          <button
            type="button"
            disabled={ocupado}
            onClick={async () => {
              setOcupado(true);
              await comprobarConector(c.id);
              setOcupado(false);
            }}
            className="h-11 cursor-pointer rounded-full border border-line-2 px-5 text-sm font-medium text-text transition-colors hover:bg-hover disabled:opacity-50"
          >
            {ocupado ? "Comprobando…" : "Comprobar ahora"}
          </button>
        )}
      </div>
    </div>
  );
}
