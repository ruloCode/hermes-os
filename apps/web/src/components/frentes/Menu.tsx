"use client";

// Menú corto que se abre desde un botón del compositor. Flechas para moverse,
// Esc y clic fuera para cerrar; el foco vuelve al botón.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";

export interface OpcionMenu {
  id: string;
  texto: string;
  nota?: string;
  /** Con valor, el menú es de elegir una. */
  elegida?: boolean;
  onClick: () => void;
}

/** Hacia dónde se abre: según dónde haya sitio alrededor del botón. */
const ABRE = {
  arriba: "bottom-full mb-2",
  abajo: "top-full mt-2",
  lado: "bottom-0 left-full ml-3",
};

export function Menu({ etiqueta, boton, clase, opciones, lado = "izquierda", abre = "arriba" }: { etiqueta: string; boton: ReactNode; clase: string; opciones: OpcionMenu[]; lado?: "izquierda" | "derecha"; abre?: keyof typeof ABRE }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const disparador = useRef<HTMLButtonElement>(null);
  const items = () => [...(caja.current?.querySelectorAll<HTMLButtonElement>("[data-item]") ?? [])];

  useEffect(() => {
    if (!abierto) return;
    (items().find((b) => b.getAttribute("aria-checked") === "true") ?? items()[0])?.focus();
    const fuera = (e: MouseEvent) => !caja.current?.contains(e.target as Node) && setAbierto(false);
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, [abierto]);

  const cerrar = () => {
    setAbierto(false);
    disparador.current?.focus();
  };
  const tecla = (e: React.KeyboardEvent) => {
    if (!abierto) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      return cerrar();
    }
    if (e.key === "Tab") return setAbierto(false);
    const paso = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!paso) return;
    e.preventDefault();
    const l = items();
    l[(l.indexOf(document.activeElement as HTMLButtonElement) + paso + l.length) % l.length]?.focus();
  };

  return (
    <div ref={caja} onKeyDown={tecla} className="relative shrink-0">
      <button ref={disparador} type="button" onClick={() => setAbierto((v) => !v)} aria-haspopup="menu" aria-expanded={abierto} aria-label={etiqueta} title={etiqueta} className={clase}>
        {boton}
      </button>
      {abierto && (
        <div
          role="menu"
          aria-label={etiqueta}
          className={`absolute z-30 ${ABRE[abre]} max-h-[min(60vh,440px)] w-[min(288px,calc(100vw-32px))] overflow-y-auto rounded-lg border border-line-2 bg-panel p-1.5 shadow-[var(--shadow-pop)] ${abre === "lado" ? "" : lado === "derecha" ? "right-0" : "left-0"}`}
        >
          {opciones.map((o) => (
            <button
              key={o.id}
              data-item
              type="button"
              role={o.elegida === undefined ? "menuitem" : "menuitemradio"}
              aria-checked={o.elegida}
              tabIndex={-1}
              onClick={() => {
                cerrar();
                o.onClick();
              }}
              className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-sm px-3 py-2 text-left outline-none hover:bg-hover focus-visible:bg-hover"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-text">{o.texto}</span>
                {o.nota && <span className="block text-sm text-text-dim">{o.nota}</span>}
              </span>
              {o.elegida && <Icon name="bien" size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
