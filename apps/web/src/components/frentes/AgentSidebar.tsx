"use client";

// Barra de la interfaz por agentes: Empezar junta, los agentes con lo último de
// cada uno, Juntas, Agenda y todo lo demás en ⌘K. No pinta fondo: el orbe de
// voz es un canvas DETRÁS de la app y su ancla vive al pie (ver VoiceDock).

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MachineSelector } from "@/components/MachineSelector";
import { PulseChip, PulseSheet } from "@/components/pulse/PulseInbox";
import { GestureChip } from "@/components/shell/GestureChip";
import { HermesMark } from "@/components/shell/HermesMark";
import { LiveMeetingChip } from "@/components/shell/LiveMeetingChip";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { UiHandsChip } from "@/components/shell/UiHandsChip";
import { VoiceDock } from "@/components/shell/VoiceDock";
import { useHermesData } from "@/hooks/useHermesData";
import { corta } from "@/lib/fechas";
import { useFrentes } from "@/state/FrentesProvider";
import { useLiveMeeting } from "@/state/LiveMeetingProvider";
import { useWorkspace } from "@/state/WorkspaceContext";
import { AgentAvatar } from "./AgentAvatar";
import { Icon } from "./Icon";

const W = 312;

export function AgentSidebar({
  anchorRef,
  open,
  onClose,
  onStart,
}: {
  anchorRef: React.RefObject<HTMLButtonElement | null>;
  /** Solo en pantallas angostas: la barra es una hoja que se abre y se cierra. */
  open: boolean;
  onClose: () => void;
  onStart: () => void;
}) {
  const pathname = usePathname();
  const ws = useWorkspace();
  const f = useFrentes();
  const live = useLiveMeeting();
  const { online } = useHermesData();
  const home = pathname === "/";
  const row = "flex h-10 w-full cursor-pointer items-center gap-3 rounded-sm px-3 text-left text-sm transition-colors";
  const on = "bg-selected text-text";
  const off = "text-text-dim hover:bg-hover hover:text-text";

  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-black/50 min-[900px]:hidden" onClick={onClose} />}
      <nav
        aria-label="Agentes"
        className={`flex h-full w-[312px] shrink-0 flex-col px-3 pt-4 pb-3 max-[899px]:fixed max-[899px]:inset-y-0 max-[899px]:left-0 max-[899px]:z-50 max-[899px]:max-w-[88vw] max-[899px]:border-r max-[899px]:border-line max-[899px]:bg-chrome ${
          open ? "" : "max-[899px]:hidden"
        }`}
      >
        <div className="flex h-9 shrink-0 items-center gap-3 px-2">
          <HermesMark size={28} />
          <span className="text-md font-semibold text-text">Hermes</span>
          <button
            type="button"
            onClick={() => ws.setPaletteOpen(true)}
            aria-label="Buscar"
            title="Buscar (⌘K)"
            className="ml-auto grid h-9 w-9 cursor-pointer place-items-center rounded-sm text-text-dim transition-colors hover:bg-hover hover:text-text"
          >
            <Icon name="buscar" />
          </button>
        </div>

        <div className="mt-4 shrink-0">
          {live.active ? (
            <LiveMeetingChip />
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                onStart();
              }}
              className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-sm border border-line-3 text-sm font-medium text-text transition-colors hover:bg-hover"
            >
              <span className="h-2.5 w-2.5 rounded-full bg-red" />
              Empezar junta
            </button>
          )}
        </div>

        <div className="mt-5 min-h-0 flex-1 overflow-y-auto hud-scroll-hide">
          {!f.loaded && <SidebarLoading online={online} />}
          <ul className="flex flex-col gap-1">
            {f.list.map((x) => {
              const active = home && ws.tab === "consola" && f.active?.id === x.id;
              return (
                <li key={x.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      f.open(x.id);
                    }}
                    aria-current={active ? "page" : undefined}
                    className={`flex w-full cursor-pointer items-center gap-3 rounded-md p-2.5 text-left text-sm transition-colors ${active ? "bg-selected" : "hover:bg-hover"}`}
                  >
                    <AgentAvatar kind={x.avatar} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <b className="truncate font-semibold text-text">{x.nombre}</b>
                        {x.ultimo && <span className="shrink-0 text-xs text-text-dim">{corta(x.ultimo.ts)}</span>}
                      </span>
                      <span className="mt-0.5 flex items-center gap-2">
                        <span className={`min-w-0 flex-1 truncate ${x.porRevisar ? "text-text" : "text-text-dim"}`}>
                          {x.escribiendo ? "Escribiendo specs…" : x.porRevisar ? "Specs por revisar" : (x.ultimo?.texto ?? "Escríbele cuando quieras")}
                        </span>
                        {x.porRevisar > 0 && (
                          <span aria-label={`${x.porRevisar} por revisar`} className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-accent-solid px-1.5 text-xs font-medium text-on-accent">
                            {x.porRevisar}
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="mt-3 flex shrink-0 flex-col gap-1 [&>div:empty]:hidden">
          <div>
            <GestureChip />
          </div>
          <div>
            <UiHandsChip />
          </div>
          <div>
            <PulseChip />
          </div>
        </div>

        <div className="mt-2 flex shrink-0 flex-col border-t border-line pt-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              ws.showPanel("reuniones");
            }}
            aria-current={home && ws.tab === "reuniones" ? "page" : undefined}
            className={`${row} ${home && ws.tab === "reuniones" ? on : off}`}
          >
            <Icon name="personas" size={16} />
            Juntas
          </button>
          <Link href="/agenda" onClick={onClose} aria-current={pathname === "/agenda" ? "page" : undefined} className={`${row} ${pathname === "/agenda" ? on : off}`}>
            <Icon name="calendario" size={16} />
            Agenda
          </Link>
          <button type="button" onClick={() => ws.setPaletteOpen(true)} className={`${row} ${off}`}>
            <Icon name="buscar" size={16} />
            <span className="flex-1">Todo lo demás</span>
            <kbd className="font-mono text-xs">⌘K</kbd>
          </button>
          <div className="mt-1 flex items-center gap-1 px-1">
            <VoiceDock anchorRef={anchorRef} collapsed sidebarWidth={W} />
            <span className="flex min-w-0 flex-1 items-center gap-2 text-xs text-text-faint">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${online ? "bg-green" : "bg-red"}`} />
              {online ? "Conectado" : "Desconectado"}
            </span>
            <ThemeToggle />
            <Ajustes />
          </div>
        </div>
        <PulseSheet />
      </nav>
    </>
  );
}

function SidebarLoading({ online }: { online: boolean }) {
  if (!online) return <p className="px-2.5 py-2 text-sm text-text-dim">El agente no responde. Los agentes aparecen cuando vuelva.</p>;
  return (
    <div role="status" aria-label="Cargando agentes" className="flex flex-col gap-4 p-2.5">
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton h-10 w-full" />
      ))}
    </div>
  );
}

/** Máquina y vuelta a la interfaz anterior: se usan poco, viven detrás de un botón. */
function Ajustes() {
  const ws = useWorkspace();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Más opciones"
        title="Más opciones"
        className="grid h-7 w-7 cursor-pointer place-items-center rounded-xs text-text-faint transition-colors hover:bg-hover hover:text-text"
      >
        <Icon name="puntos" size={16} />
      </button>
      {open && (
        <div className="absolute right-0 bottom-full z-50 mb-2 w-[248px] rounded-md border border-line bg-panel p-2 shadow-[var(--shadow-pop)]">
          <MachineSelector />
          <button
            type="button"
            onClick={() => ws.setUi("clasica")}
            className="mt-1 flex h-9 w-full cursor-pointer items-center rounded-sm px-2.5 text-left text-sm text-text-dim transition-colors hover:bg-hover hover:text-text"
          >
            Interfaz anterior
          </button>
        </div>
      )}
    </div>
  );
}
