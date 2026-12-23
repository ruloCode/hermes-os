"use client";

// Ajustes: una sola ventana sobre lo que estés haciendo. Se abre con el botón
// del pie de la barra o desde ⌘K (que puede ir directo a una sección).

import { useEffect, useLayoutEffect, useRef } from "react";
import { MachineSelector } from "@/components/MachineSelector";
import { AgentAvatar } from "@/components/frentes/AgentAvatar";
import { Icon } from "@/components/frentes/Icon";
import { Segmented } from "@/components/ui/Segmented";
import { useFrentes } from "@/state/FrentesProvider";
import { useTheme, type ThemePref } from "@/state/ThemeProvider";
import { useWorkspace, type SeccionAjustes } from "@/state/WorkspaceContext";
import { Conectores } from "./Conectores";
import { Uso } from "./Uso";

const SECCIONES: { id: SeccionAjustes; nombre: string }[] = [
  { id: "general", nombre: "General" },
  { id: "agentes", nombre: "Agentes" },
  { id: "conectores", nombre: "Conectores" },
  { id: "uso", nombre: "Uso" },
];

export function AjustesDialog() {
  const { ajustes } = useWorkspace();
  return ajustes ? <Ventana seccion={ajustes} /> : null;
}

function Ventana({ seccion }: { seccion: SeccionAjustes }) {
  const { setAjustes, paletteOpen } = useWorkspace();
  const ref = useRef<HTMLDialogElement>(null);
  const cerrar = () => setAjustes(null);

  // <dialog> nativo: foco atrapado, Esc y vuelta del foco sin librerías.
  // En layout: el close() debe correr antes de quitarlo del DOM, o el foco no vuelve.
  useLayoutEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  // ⌘K se pinta DEBAJO de un <dialog> modal: si se abre, la ventana se quita.
  useEffect(() => {
    if (paletteOpen) setAjustes(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paletteOpen]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="ajustes-titulo"
      onCancel={(e) => {
        e.preventDefault();
        cerrar();
      }}
      // Esc cierra la ventana y nada más (los atajos globales también lo escuchan).
      onKeyDown={(e) => e.key === "Escape" && e.stopPropagation()}
      onMouseDown={(e) => e.target === ref.current && cerrar()}
      className="m-auto h-[min(780px,calc(100dvh-48px))] max-h-none w-[min(1080px,calc(100vw-48px))] max-w-none overflow-hidden rounded-xl border border-line bg-panel p-0 text-text shadow-[var(--shadow-pop)] backdrop:bg-black/50 max-[699px]:h-dvh max-[699px]:w-screen max-[699px]:rounded-none max-[699px]:border-0"
    >
      <div className="flex h-full max-[699px]:flex-col">
        <nav
          aria-label="Ajustes"
          className="flex w-[216px] shrink-0 flex-col gap-1 border-r border-line p-3 pt-4 max-[699px]:order-2 max-[699px]:w-full max-[699px]:flex-row max-[699px]:border-r-0 max-[699px]:overflow-x-auto max-[699px]:border-b max-[699px]:px-4 max-[699px]:pt-0"
        >
          {SECCIONES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setAjustes(s.id)}
              aria-current={s.id === seccion ? "page" : undefined}
              className={`flex h-11 cursor-pointer items-center rounded-sm px-3 text-left text-sm transition-colors ${
                s.id === seccion ? "bg-selected font-medium text-text" : "text-text-dim hover:bg-hover hover:text-text"
              }`}
            >
              {s.nombre}
            </button>
          ))}
        </nav>
        <div className="contents min-[700px]:flex min-[700px]:min-w-0 min-[700px]:flex-1 min-[700px]:flex-col">
          <header className="flex h-18 shrink-0 items-center justify-between pr-4 pl-10 max-[699px]:order-1 max-[699px]:h-16 max-[699px]:pr-2 max-[699px]:pl-5">
            <h2 id="ajustes-titulo" className="text-lg font-semibold">
              {SECCIONES.find((s) => s.id === seccion)?.nombre}
            </h2>
            <button
              type="button"
              onClick={cerrar}
              aria-label="Cerrar"
              className="grid h-11 w-11 cursor-pointer place-items-center rounded-sm text-text-dim transition-colors hover:bg-hover hover:text-text"
            >
              <Icon name="cerrar" />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-10 pt-2 pb-10 max-[699px]:order-3 max-[699px]:px-5 max-[699px]:pt-6">
            {seccion === "general" && <General />}
            {seccion === "agentes" && <Agentes />}
            {seccion === "conectores" && <Conectores />}
            {seccion === "uso" && <Uso />}
          </div>
        </div>
      </div>
    </dialog>
  );
}

function Fila({ titulo, detalle, children }: { titulo: string; detalle?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line py-3 first:border-t-0">
      <div className="min-w-0">
        <p className="text-sm text-text">{titulo}</p>
        {detalle && <p className="mt-0.5 text-sm text-text-dim">{detalle}</p>}
      </div>
      {children}
    </div>
  );
}

const TEMAS: { value: ThemePref; label: string }[] = [
  { value: "system", label: "Sistema" },
  { value: "light", label: "Claro" },
  { value: "dark", label: "Oscuro" },
];

function General() {
  const theme = useTheme();
  const ws = useWorkspace();
  const agentes = ws.ui === "agentes";
  return (
    <>
      <Fila titulo="Apariencia">
        <Segmented value={theme.pref} options={TEMAS} onChange={theme.setPref} ariaLabel="Apariencia" />
      </Fila>
      <Fila
        titulo={agentes ? "Interfaz anterior" : "Interfaz por agentes"}
        detalle={agentes ? "La barra con todas las secciones. Para volver: ⌘K, Ajustes." : "Una conversación por agente, con las juntas al centro."}
      >
        <button
          type="button"
          onClick={() => {
            ws.setAjustes(null);
            ws.setUi(agentes ? "clasica" : "agentes");
          }}
          className="h-9 cursor-pointer rounded-sm border border-line-2 px-3.5 text-sm text-text transition-colors hover:bg-hover"
        >
          Cambiar
        </button>
      </Fila>
      {/* Con una sola máquina no hay nada que elegir y no pinta nada. */}
      <div className="max-w-[320px] py-3 empty:hidden">
        <MachineSelector />
      </div>
    </>
  );
}

function Agentes() {
  const f = useFrentes();
  const { setAjustes } = useWorkspace();
  if (!f.list.length) return <p className="text-sm text-text-dim">{f.loaded ? "Todavía no hay agentes." : "Cargando agentes…"}</p>;
  return (
    <ul className="-mx-3">
      {f.list.map((x) => (
        <li key={x.id}>
          <button
            type="button"
            onClick={() => {
              setAjustes(null);
              f.open(x.id, { view: "ficha" });
            }}
            className="flex w-full cursor-pointer items-center gap-4 rounded-md p-3 text-left transition-colors hover:bg-hover"
          >
            <AgentAvatar kind={x.avatar} size={36} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-text">{x.nombre}</span>
              {/* Un solo proyecto que se llama igual no dice nada nuevo. */}
              {x.proyectos.some((p) => p.name !== x.nombre) && (
                <span className="mt-0.5 block truncate text-sm text-text-dim">{x.proyectos.map((p) => p.name).join(", ")}</span>
              )}
            </span>
            <span className="text-text-faint">
              <Icon name="sigue" size={16} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
