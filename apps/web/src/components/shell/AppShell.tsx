"use client";

// Shell del workspace: barra lateral + lienzo enmarcado.
// Vive en el layout, así que PERSISTE entre navegaciones: las vistas se montan
// una vez y se alternan con CSS — la llamada de voz, los streams de la consola
// y el canvas del grafo sobreviven al cambiar de vista.
// Rutas fuera del workspace (p. ej. /dev/ui) se renderizan sin shell.
//
// v5 (2026-10): TODO el cromo (marca, máquina, buscar, destinos, voz, estado)
// vive en la barra lateral, y cada vista ocupa una hoja enmarcada (`app-canvas`)
// que abre con su propio ViewHeader. Ya no hay topbar global ni barra de voz
// flotante: el lienzo es 100% contenido.

import { useCallback, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useTheme } from "@/state/ThemeProvider";
import { useWorkspace } from "@/state/WorkspaceContext";
import { useOrbState } from "@/components/voice/orbState";
import { VoiceOrb3D } from "@/components/voice/VoiceOrb3D";
import { useHermesData } from "@/hooks/useHermesData";
import { useAgentEvents } from "@/hooks/useAgentEvents";
import { useHotkeys } from "@/hooks/useHotkeys";
import { Sidebar } from "./Sidebar";
import { AgentSidebar } from "@/components/frentes/AgentSidebar";
import { Icon } from "@/components/frentes/Icon";
import { AjustesDialog } from "@/components/ajustes/AjustesDialog";
import { JuntaDialogs } from "@/components/juntas/JuntaDialogs";
import { useJuntas } from "@/state/JuntasProvider";
import { Toasts } from "@/components/Toasts";
import { VersionNueva } from "./VersionNueva";
import { CommandPalette } from "@/components/CommandPalette";
import { VoiceClientTools } from "@/components/VoiceClientTools";
import { ClapToLights } from "@/components/ClapToLights";
import { EnglishTutorTools } from "@/components/EnglishTutorTools";
import { VoiceEventsBridge } from "@/components/VoiceEventsBridge";
import { VoiceSessionBridge } from "@/components/VoiceSessionBridge";
import { VoiceScopeRouter } from "@/components/VoiceScopeRouter";
import { OrquestadorView } from "@/components/views/OrquestadorView";
import { FinanzasView } from "@/components/views/FinanzasView";
import { HabitosView } from "@/components/views/HabitosView";
import { InglesView } from "@/components/views/InglesView";
import { AgendaView } from "@/components/views/AgendaView";
import { EstudioView } from "@/components/views/EstudioView";
import { ComposicionView } from "@/components/views/ComposicionView";
import { EntenderView } from "@/components/views/EntenderView";
import { GymView } from "@/components/views/GymView";
import { DojoView } from "@/components/views/DojoView";
import { EquipoView } from "@/components/views/EquipoView";
import { GastoView } from "@/components/gasto/GastoView";
import { EN_NUBE } from "@/lib/nube-api";
import { NubeView } from "@/components/nube/NubeView";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const theme = useTheme();
  const ws = useWorkspace();
  const { projects } = useHermesData();
  const { events } = useAgentEvents();
  const { state: orbState, getVolume } = useOrbState();
  // Atajos globales: ⌘K palette · ⌘1..7 tabs · ⌘B sidebar · Esc.
  useHotkeys();

  // El orbe 3D vive en el SHELL, no en el home: su ancla es el botón del
  // VoiceDock al pie de la barra lateral, que existe en todas las rutas. `simplified` va siempre en
  // true porque a ~19px de radio el relieve del ruido se lee como suciedad.
  const orbAnchorRef = useRef<HTMLButtonElement>(null);
  const agentes = ws.ui === "agentes";
  const juntas = useJuntas();
  // En pantallas angostas la barra de agentes es una hoja.
  const [menu, setMenu] = useState(false);
  const getOrbAnchor = useCallback(() => orbAnchorRef.current, []);

  // Fuera del workspace (galería /dev/ui, futuras rutas sueltas): sin shell.
  // /vida vive como redirect a /finanzas (app/vida/page.tsx).
  const WORKSPACE_VIEWS: Record<string, string> = {
    "/": "orquestador",
    "/finanzas": "finanzas",
    "/habitos": "habitos",
    "/ingles": "ingles",
    "/agenda": "agenda",
    "/estudio": "estudio",
    "/composicion": "composicion",
    "/entender": "entender",
    "/gimnasio": "gimnasio",
    "/dojo": "dojo",
    "/equipo": "equipo",
    "/gasto": "gasto",
    "/nube": "nube",
  };
  const view = WORKSPACE_VIEWS[pathname];
  if (!view) return <>{children}</>;

  return (
    <>
      {/* Bridges de voz sin render: tools + avisos + transcripción + scope.
          Montados UNA vez para toda la app (antes /vida duplicaba el árbol y
          navegar cortaba la llamada). */}
      <VoiceClientTools
        projects={projects}
        onFocusProject={ws.focusProject}
        onShowPanel={ws.showPanel}
        onWork={ws.launchClaudeRun}
      />
      <EnglishTutorTools />
      <VoiceEventsBridge events={events} />
      {/* onConnected NO navega: la llamada se queda donde estés. Antes saltaba
          al tab "voz" y te sacaba del home justo cuando el orbe —que ES el
          botón de la llamada— vive ahí. Hablar y escribir ocurren en el mismo
          sitio. */}
      <VoiceSessionBridge events={events} />
      <VoiceScopeRouter />
      <VersionNueva />
      {/* 👏👏 = toggle de la tira de luces mientras la llamada está activa. */}
      <ClapToLights />

      {/* Canvas fijo a toda la ventana, detrás de la UI (pointer-events:none).
          En una caja del tamaño del orbe, anillos y partículas se recortan. */}
      {/* Con la barra de agentes el orbe solo existe durante una llamada. */}
      {(!agentes || (orbState !== "off" && orbState !== "na")) && (
        <VoiceOrb3D
          key={theme.resolved}
          getAnchor={getOrbAnchor}
          simplified
          state={orbState}
          getVolume={getVolume}
        />
      )}

      {agentes && (
        <div className="fixed inset-x-0 top-0 z-30 flex h-12 items-center gap-2 border-b border-line bg-chrome px-2 min-[900px]:hidden">
          <button
            type="button"
            onClick={() => setMenu(true)}
            aria-label="Abrir los agentes"
            className="grid h-11 w-11 cursor-pointer place-items-center rounded-sm text-text-dim hover:bg-hover hover:text-text"
          >
            <Icon name="menu" size={20} />
          </button>
          <span className="flex-1 text-sm font-semibold text-text">Hermes</span>
          {!EN_NUBE && <button
            type="button"
            onClick={() => (ws.showPanel("reuniones"), juntas.empezar())}
            className="flex h-9 cursor-pointer items-center gap-2 rounded-sm border border-line-3 px-3 text-sm text-text"
          >
            <span className="h-2 w-2 rounded-full bg-red" />
            {juntas.enVivo ? "Junta en vivo" : "Empezar junta"}
          </button>}
        </div>
      )}
      <div className={`relative z-2 flex h-screen ${agentes ? "max-[899px]:h-dvh max-[899px]:pt-12" : ""}`}>
        {agentes ? (
          <AgentSidebar anchorRef={orbAnchorRef} open={menu} onClose={() => setMenu(false)} onStart={() => juntas.empezar()} onAdd={() => juntas.agregar()} />
        ) : (
          <Sidebar anchorRef={orbAnchorRef} />
        )}
        {/* El lienzo: una hoja enmarcada sobre el cromo. `px-6` es el margen
            que el ViewHeader de cada vista anula (-mx-6) para ir a sangre. */}
        <main className={`flex min-w-0 flex-1 flex-col overflow-hidden ${agentes ? "border-line bg-bg min-[900px]:border-l" : "app-canvas my-2 mr-2"}`}>
          <div className="flex min-h-0 flex-1 flex-col px-6 pb-5 max-[599px]:px-4">
            <div className={`min-h-0 flex-1 ${view === "orquestador" ? "flex flex-col" : "hidden"}`}>
              <OrquestadorView />
            </div>
            <div className={`min-h-0 flex-1 ${view === "finanzas" ? "flex flex-col" : "hidden"}`}>
              <FinanzasView />
            </div>
            <div className={`min-h-0 flex-1 ${view === "habitos" ? "flex flex-col" : "hidden"}`}>
              <HabitosView />
            </div>
            <div className={`min-h-0 flex-1 ${view === "ingles" ? "flex flex-col" : "hidden"}`}>
              <InglesView active={view === "ingles"} />
            </div>
            <div className={`min-h-0 flex-1 ${view === "agenda" ? "flex flex-col" : "hidden"}`}>
              <AgendaView />
            </div>
            <div className={`min-h-0 flex-1 ${view === "estudio" ? "flex flex-col" : "hidden"}`}>
              <EstudioView />
            </div>
            <div className={`min-h-0 flex-1 ${view === "composicion" ? "flex flex-col" : "hidden"}`}>
              <ComposicionView active={view === "composicion"} />
            </div>
            <div className={`min-h-0 flex-1 ${view === "entender" ? "flex flex-col" : "hidden"}`}>
              <EntenderView />
            </div>
            <div className={`min-h-0 flex-1 ${view === "gimnasio" ? "flex flex-col" : "hidden"}`}>
              <GymView active={view === "gimnasio"} />
            </div>
            <div className={`min-h-0 flex-1 ${view === "dojo" ? "flex flex-col" : "hidden"}`}>
              <DojoView active={view === "dojo"} />
            </div>
            <div className={`min-h-0 flex-1 ${view === "equipo" ? "flex flex-col" : "hidden"}`}>
              <EquipoView active={view === "equipo"} />
            </div>
            <div className={`min-h-0 flex-1 ${view === "gasto" ? "flex flex-col" : "hidden"}`}>
              <GastoView active={view === "gasto"} />
            </div>
            <div className={`min-h-0 flex-1 ${view === "nube" ? "flex flex-col" : "hidden"}`}>
              <NubeView active={view === "nube"} />
            </div>
          </div>
        </main>
      </div>

      {/* Avisos flotantes de tareas/runs terminados (mismo SSE de events) */}
      <Toasts events={events} />
      <JuntaDialogs />
      <AjustesDialog />
      {/* Palette de comandos (⌘K) */}
      <CommandPalette />
      {/* children = páginas marcador (devuelven null); deja el slot presente */}
      {children}
    </>
  );
}
