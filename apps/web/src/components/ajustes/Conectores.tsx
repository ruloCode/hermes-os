"use client";

// Conectores: la galería. Primero lo que necesita algo del dueño, después lo que
// funciona y al final lo que se puede conectar. Aquí no se conoce ningún
// servicio en particular: todo lo dice el agente.

import { useRef, useState } from "react";
import { CATEGORIAS_CONECTOR, type CategoriaConector, type ConectorView } from "@hermes/shared";
import { Icon } from "@/components/frentes/Icon";
import { PanelState } from "@/components/ui/PanelState";
import { refrescarConectores, useConectores } from "@/lib/conectores";
import { BotonConectar, ConectorDetalle } from "./ConectorDetalle";
import { Logo } from "./Logo";

const plano = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function Conectores() {
  const [abierto, setAbierto] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState<CategoriaConector | null>(null);
  const ultimo = useRef<string | null>(null);
  // Mientras se autoriza en el navegador se mira seguido; el agente es quien se entera.
  const [rapido, setRapido] = useState(false);
  const { lista, error } = useConectores(rapido ? 2_000 : 60_000);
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
  if (c) return <ConectorDetalle key={c.id} c={c} volver={() => setAbierto(null)} />;

  const q = plano(busca.trim());
  const visibles = lista.filter(
    (x) => (!categoria || x.categoria === categoria) && (!q || plano(`${x.nombre} ${x.resumen} ${x.puede.map((p) => p.texto).join(" ")}`).includes(q)),
  );
  const grupos = [
    { titulo: "Necesita algo de ti", suyos: visibles.filter((x) => x.estado === "atencion") },
    { titulo: "Conectados", suyos: visibles.filter((x) => x.estado === "bien") },
    { titulo: "No responden ahora", suyos: visibles.filter((x) => x.estado === "caido") },
    ...CATEGORIAS_CONECTOR.map((g) => ({
      titulo: `Para conectar: ${g.nombre.toLowerCase()}`,
      suyos: visibles.filter((x) => x.estado === "sin-configurar" && x.categoria === g.id),
    })),
  ].filter((g) => g.suyos.length);
  const abrir = (id: string) => {
    ultimo.current = id;
    setAbierto(id);
  };

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <label className="flex h-11 items-center gap-2.5 rounded-full border border-line-2 px-4 text-text-dim focus-within:border-text-dim">
          <Icon name="buscar" size={18} />
          <span className="sr-only">Buscar un conector</span>
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder={`Buscar entre ${lista.length} conectores`}
            className="min-w-0 flex-1 bg-transparent text-md text-text outline-none placeholder:text-text-dim"
          />
        </label>
        <div role="group" aria-label="Categoría" className="flex flex-wrap gap-2">
          {[{ id: null, nombre: "Todos" }, ...CATEGORIAS_CONECTOR.filter((g) => lista.some((x) => x.categoria === g.id))].map((g) => (
            <button
              key={g.id ?? "todos"}
              type="button"
              aria-pressed={categoria === g.id}
              onClick={() => setCategoria(g.id)}
              className={`h-9 cursor-pointer rounded-full px-3.5 text-sm transition-colors ${
                categoria === g.id ? "bg-text font-medium text-bg" : "bg-panel-2 text-text-dim hover:text-text"
              }`}
            >
              {g.nombre}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="text-sm text-red">{error} Esto es lo último que se supo.</p>}
      {!grupos.length && <p className="text-sm text-text-dim">Ningún conector coincide con «{busca.trim()}».</p>}
      {grupos.map((g) => (
        <section key={g.titulo} aria-label={g.titulo}>
          <h3 className="text-sm text-text-dim">{g.titulo}</h3>
          <ul className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 max-[899px]:grid-cols-1">
            {g.suyos.map((x) => (
              <Tarjeta key={x.id} c={x} abrir={() => abrir(x.id)} foco={ultimo.current === x.id} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Tarjeta({ c, abrir, foco }: { c: ConectorView; abrir: () => void; foco: boolean }) {
  const mal = c.estado === "atencion" || c.estado === "caido";
  const conBoton = !!c.conectar && (c.estado === "sin-configurar" || c.estado === "atencion");
  return (
    <li className="-mx-3 flex min-h-18 items-center gap-3 rounded-md px-3 transition-colors focus-within:bg-hover hover:bg-hover">
      <button type="button" autoFocus={foco} onClick={abrir} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 self-stretch py-3 text-left">
        <Logo id={c.id} nombre={c.nombre} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-md font-medium text-text">{c.nombre}</span>
          <span className={`mt-0.5 block text-sm text-text-dim ${mal ? "" : "line-clamp-2"}`}>{mal ? (c.detalle ?? c.resumen) : c.resumen}</span>
        </span>
        {!conBoton && (
          <span className={mal ? "text-amber" : c.estado === "bien" ? "text-green" : "text-text-faint"}>
            <Icon name={c.estado === "bien" ? "bien" : "sigue"} size={16} />
          </span>
        )}
      </button>
      {conBoton && <BotonConectar c={c} compacto />}
    </li>
  );
}
