"use client";

// Barra de la interfaz por agentes, en dos anchos: solo caras (angosta) o caras
// con nombre y lo último de cada uno. Lo demás vive en tres botones: «+» crea,
// la cuadrícula lleva a las otras vistas y tu inicial abre lo tuyo. Lo que solo
// a veces importa (junta en curso, cámara, llamada, sin conexión) aparece solo.
// No pinta fondo: el orbe de voz es un canvas DETRÁS de la app (ver VoiceDock).

import { useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { FRENTE_GENERAL, respondiendo, type EstadoTurno, type FrenteResumen } from "@hermes/shared";
import { NubeChip } from "@/components/nube/NubeChip";
import { PulseSheet } from "@/components/pulse/PulseInbox";
import { GestureChip } from "@/components/shell/GestureChip";
import { LiveMeetingChip } from "@/components/shell/LiveMeetingChip";
import { UiHandsChip } from "@/components/shell/UiHandsChip";
import { VoiceDock } from "@/components/shell/VoiceDock";
import { useOrbState } from "@/components/voice/orbState";
import { useHermesData } from "@/hooks/useHermesData";
import { paseActual } from "@/lib/candado";
import { useConectores } from "@/lib/conectores";
import { OWNER } from "@/lib/owner";
import { EN_NUBE } from "@/lib/nube-api";
import { PULSE_OPEN_EVENT, usePulseInbox } from "@/lib/pulse-api";
import { useFrentes } from "@/state/FrentesProvider";
import { useLiveMeeting } from "@/state/LiveMeetingProvider";
import { useTheme } from "@/state/ThemeProvider";
import { useWorkspace } from "@/state/WorkspaceContext";
import { AgentAvatar } from "./AgentAvatar";
import { Icon } from "./Icon";
import { Menu, type OpcionMenu } from "./Menu";

const ANCHA = 264;
const ANGOSTA = 86;
/** Arrastrando el borde, dónde cambia de un ancho al otro. */
const CORTE = 176;

const REDONDO =
  "relative grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full text-text-dim transition-colors hover:bg-hover hover:text-text";
const RELLENO = `${REDONDO} border border-line bg-panel`;
const TEMAS = { system: "Sistema", light: "Claro", dark: "Oscuro" } as const;

const iniciales = OWNER.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");

/** Sin pase en esta ventana, aunque la lista venga de cuando lo había. */
const cerrado = (x: FrenteResumen) => !!x.candado && !paseActual();

/** Lo último de cada agente en una línea. */
function resumen(x: FrenteResumen, t?: EstadoTurno): string {
  if (respondiendo(t)) return t!.cola.length ? `Respondiendo, ${t!.cola.length} en cola` : "Respondiendo…";
  if (x.escribiendo) return "Escribiendo specs…";
  if (x.porRevisar) return "Specs por revisar";
  if (cerrado(x)) return "Bloqueado";
  if (x.pendientes?.sigue) return x.pendientes.sigue;
  return x.ultimo?.texto ?? "Escríbele cuando quieras";
}

function Punto({ clase = "bg-accent-solid" }: { clase?: string }) {
  return <span aria-hidden className={`absolute top-0 right-0 h-2.5 w-2.5 rounded-full ring-2 ring-chrome ${clase}`} />;
}

export function AgentSidebar({
  anchorRef,
  open,
  onClose,
  onStart,
  onAdd,
}: {
  anchorRef: React.RefObject<HTMLButtonElement | null>;
  /** Solo en pantallas angostas: la barra es una hoja que se abre y se cierra. */
  open: boolean;
  onClose: () => void;
  onStart: () => void;
  onAdd: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const ws = useWorkspace();
  const f = useFrentes();
  const live = useLiveMeeting();
  const tema = useTheme();
  const { online } = useHermesData();
  const { state: voz } = useOrbState();
  const bandeja = usePulseInbox();
  // Un permiso vencido no se nota hasta que hace falta: la barra lo dice antes.
  const pendiente = useConectores(15 * 60_000).lista?.find((c) => c.estado === "atencion");
  // La hoja de pantallas angostas siempre va con nombres.
  const ancha = ws.sidebarOpen || open;
  const enLlamada = voz !== "off" && voz !== "na";

  const general = f.list.find((x) => x.id === FRENTE_GENERAL);
  const otros = f.list.filter((x) => x !== general);
  const activo = (x: FrenteResumen) => pathname === "/" && ws.tab === "consola" && f.active?.id === x.id;
  const abrir = (id: string) => {
    onClose();
    f.open(id);
  };
  const ir = (hacer: () => void) => () => {
    onClose();
    hacer();
  };

  const porVer = bandeja.status === "ok" ? bandeja.data.counts : null;
  const crear: OpcionMenu[] = [
    { id: "junta", texto: "Empezar junta", nota: "Hermes escucha y te ayuda en vivo", onClick: ir(onStart) },
    { id: "agregar", texto: "Agregar una junta", nota: "Desde una grabación o su texto", onClick: ir(onAdd) },
  ];
  const vistas: OpcionMenu[] = [
    { id: "juntas", texto: "Juntas", onClick: ir(() => ws.showPanel("reuniones")) },
    { id: "agenda", texto: "Agenda", onClick: ir(() => router.push("/agenda")) },
    {
      id: "bandeja",
      texto: "Bandeja",
      nota: porVer?.live ? `${porVer.live} por ver${porVer.urgent ? `, ${porVer.urgent} urgente${porVer.urgent === 1 ? "" : "s"}` : ""}` : "Nada por ver",
      onClick: ir(() => window.dispatchEvent(new Event(PULSE_OPEN_EVENT))),
    },
    { id: "nube", texto: "Nube", nota: "Lo que corre en tu servidor", onClick: ir(() => router.push("/nube")) },
    { id: "todo", texto: "Todo lo demás", nota: "Finanzas, hábitos, inglés, estudio… (⌘K)", onClick: ir(() => ws.setPaletteOpen(true)) },
  ].filter((v) => !EN_NUBE || v.id === "nube");
  const mio: OpcionMenu[] = [
    ...(pendiente ? [{ id: "pendiente", texto: `${pendiente.nombre} necesita algo de ti`, onClick: ir(() => ws.setAjustes("conectores")) }] : []),
    { id: "ajustes", texto: "Ajustes", onClick: ir(() => ws.setAjustes("general")) },
    { id: "uso", texto: "Uso del plan", onClick: ir(() => ws.setAjustes("uso")) },
    { id: "tema", texto: "Apariencia", nota: TEMAS[tema.pref], onClick: tema.cycle },
    { id: "barra", texto: ancha ? "Contraer la barra" : "Ampliar la barra", nota: "⌘B", onClick: ws.toggleSidebar },
  ].filter((v) => !EN_NUBE || v.id === "tema" || v.id === "barra");

  const buscar = (clase: string) => EN_NUBE ? null : (
    <button type="button" onClick={ir(() => ws.setPaletteOpen(true))} aria-label="Buscar" title="Buscar (⌘K)" className={clase}>
      <Icon name="buscar" />
    </button>
  );
  const cuadricula = (
    <Menu
      etiqueta="Otras vistas"
      boton={
        <>
          <Icon name="cuadricula" />
          {!!porVer?.live && <Punto clase={porVer.urgent ? "bg-amber" : "bg-accent-solid"} />}
        </>
      }
      clase={ancha ? RELLENO : REDONDO}
      opciones={vistas}
      abre={ancha ? "arriba" : "lado"}
    />
  );
  const yo = (
    <Menu
      etiqueta={!online ? "Tu cuenta: Hermes no responde" : pendiente ? `Tu cuenta: ${pendiente.nombre} necesita algo de ti` : "Tu cuenta y ajustes"}
      boton={
        <>
          <span className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-panel text-sm text-text-dim">
            {iniciales || <Icon name="puntos" size={16} />}
            {(!online || pendiente) && <Punto clase={online ? "bg-amber" : "bg-red"} />}
          </span>
          {ancha && <span className="min-w-0 truncate text-sm text-text">{online ? OWNER || "Ajustes" : "Sin conexión"}</span>}
        </>
      }
      clase={ancha ? "flex cursor-pointer items-center gap-2.5 rounded-full pr-3 transition-colors hover:bg-hover" : "grid cursor-pointer place-items-center rounded-full"}
      opciones={mio}
      abre={ancha ? "arriba" : "lado"}
    />
  );

  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-black/50 min-[900px]:hidden" onClick={onClose} />}
      <nav
        aria-label="Agentes"
        style={{ width: ancha ? ANCHA : ANGOSTA }}
        className={`shell-nav agentes-nav relative z-20 flex h-full shrink-0 flex-col pb-3 max-[899px]:fixed max-[899px]:inset-y-0 max-[899px]:left-0 max-[899px]:z-50 max-[899px]:border-r max-[899px]:border-line max-[899px]:bg-chrome ${
          open ? "" : "max-[899px]:hidden"
        } ${ancha ? "px-2.5" : "items-center"}`}
      >
        {ancha ? (
          <div className="flex h-14 shrink-0 items-center justify-end gap-2">
            {buscar(RELLENO)}
            {!EN_NUBE && <Menu etiqueta="Crear" boton={<Icon name="mas" />} clase={RELLENO} opciones={crear} abre="abajo" />}
          </div>
        ) : (
          <div className="agentes-aire shrink-0" />
        )}

        {!f.loaded && <Cargando online={online} ancha={ancha} />}
        {general && (
          <button
            type="button"
            onClick={() => abrir(general.id)}
            aria-current={activo(general) ? "page" : undefined}
            aria-label={ancha ? undefined : general.nombre}
            title={ancha ? undefined : general.nombre}
            className={`flex shrink-0 cursor-pointer flex-col items-center justify-center transition-colors ${
              ancha ? "mx-auto mt-2 w-24 gap-1.5 rounded-lg px-1.5 pt-2 pb-1.5" : "h-[54px] w-[54px] rounded-lg"
            } ${activo(general) ? "bg-selected" : "hover:bg-hover"}`}
          >
            <span className="relative">
              <AgentAvatar kind={general.avatar} size={ancha ? 58 : 38} />
              {general.porRevisar > 0 && <Punto />}
            </span>
            {ancha && <span className="w-full truncate text-center text-xs text-text">{general.nombre}</span>}
          </button>
        )}
        {general && !ancha && <div className="my-3 h-px w-[54px] shrink-0 bg-line" />}

        <ul className={`hud-scroll-hide flex min-h-0 flex-1 flex-col overflow-y-auto ${ancha ? "mt-4 gap-0.5" : "w-full items-center gap-1"}`}>
          {otros.map((x) => (
            <li key={x.id}>
              <button
                type="button"
                onClick={() => abrir(x.id)}
                aria-current={activo(x) ? "page" : undefined}
                aria-label={ancha ? undefined : `${x.nombre}${x.porRevisar ? `, ${x.porRevisar} por revisar` : ""}${x.pendientes?.aprietan ? `, ${x.pendientes.aprietan} para hoy o mañana` : ""}`}
                title={ancha ? undefined : `${x.nombre}: ${resumen(x, f.turnos[x.id])}`}
                className={`flex cursor-pointer items-center rounded-lg text-left transition-colors ${ancha ? "w-full gap-2.5 px-2 py-2" : "h-[54px] w-[54px] justify-center"} ${
                  activo(x) ? "bg-selected" : "hover:bg-hover"
                }`}
              >
                <span className="relative shrink-0">
                  <AgentAvatar kind={x.avatar} size={ancha ? 40 : 38} />
                  {x.porRevisar > 0 ? <Punto /> : !!x.pendientes?.aprietan && <Punto clase="bg-amber" />}
                </span>
                {ancha && (
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-text">{x.nombre}</span>
                    <span className="block truncate text-sm text-text-dim">{resumen(x, f.turnos[x.id])}</span>
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>

        {/* Solo mientras pasa algo. En angosta, la junta es un punto con su reloj en el título. */}
        <div className={`flex shrink-0 flex-col gap-1 [&>div:empty]:hidden ${ancha ? "" : "items-center"}`}>
          {live.active &&
            (ancha ? (
              <LiveMeetingChip />
            ) : (
              <button
                type="button"
                onClick={() => (live.isClass ? router.push("/ingles") : ws.showPanel("reuniones"))}
                aria-label={live.isClass ? "Ir a la clase en vivo" : "Ir a la junta en vivo"}
                title={live.isClass ? "Clase en vivo" : "Junta en vivo"}
                className={REDONDO}
              >
                <span className="pulse-dot h-3 w-3 rounded-full bg-red" />
              </button>
            ))}
          <NubeChip ancha={ancha} alIr={onClose} />
          <div className={ancha ? "" : "w-[70px] overflow-hidden rounded-sm"}>
            <GestureChip />
          </div>
          <div className={ancha ? "" : "w-[70px] overflow-hidden rounded-sm"}>
            <UiHandsChip />
          </div>
          {enLlamada && <VoiceDock anchorRef={anchorRef} collapsed={!ancha} sidebarWidth={ancha ? ANCHA : ANGOSTA} />}
        </div>

        {ancha ? (
          <div className="mt-2 flex shrink-0 items-center justify-between">
            {yo}
            {cuadricula}
          </div>
        ) : (
          <div className="mt-2 flex shrink-0 flex-col items-center gap-1">
            <button type="button" onClick={ws.toggleSidebar} aria-label="Ampliar la barra" title="Ampliar la barra (⌘B)" className={REDONDO}>
              <Icon name="panel" />
            </button>
            {!EN_NUBE && <Menu etiqueta="Crear" boton={<Icon name="mas" />} clase={REDONDO} opciones={crear} abre="lado" />}
            {buscar(REDONDO)}
            {cuadricula}
            <div className="mt-2">{yo}</div>
          </div>
        )}
        <Borde ancha={ancha} toggle={ws.toggleSidebar} />
        <PulseSheet />
      </nav>
    </>
  );
}

/** El borde de la barra: se arrastra o se pulsa para cambiar de ancho. */
function Borde({ ancha, toggle }: { ancha: boolean; toggle: () => void }) {
  const arrastre = useRef<{ x: number; movido: boolean } | null>(null);
  return (
    <div
      aria-hidden
      title={ancha ? "Contraer (⌘B)" : "Ampliar (⌘B)"}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        arrastre.current = { x: e.clientX, movido: false };
      }}
      onPointerMove={(e) => {
        const a = arrastre.current;
        if (!a) return;
        if (Math.abs(e.clientX - a.x) > 4) a.movido = true;
        if (a.movido && e.clientX > CORTE !== ancha) toggle();
      }}
      onPointerUp={() => {
        if (arrastre.current && !arrastre.current.movido) toggle();
        arrastre.current = null;
      }}
      onPointerCancel={() => (arrastre.current = null)}
      className="group absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize touch-none max-[899px]:hidden"
    >
      <span className="mx-auto block h-full w-0.5 transition-colors group-hover:bg-accent-solid group-active:bg-accent-solid" />
    </div>
  );
}

function Cargando({ online, ancha }: { online: boolean; ancha: boolean }) {
  if (!online)
    return ancha ? <p className="px-2 py-2 text-sm text-text-dim">El agente no responde. Los agentes aparecen cuando vuelva.</p> : null;
  return (
    <div role="status" aria-label="Cargando agentes" className={`flex flex-col gap-3 py-2 ${ancha ? "px-2" : "items-center"}`}>
      {[0, 1, 2].map((i) => (
        <div key={i} className={`skeleton h-10 ${ancha ? "w-full" : "w-10 rounded-full"}`} />
      ))}
    </div>
  );
}
