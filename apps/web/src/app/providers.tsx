"use client";

import { ConversationProvider } from "@elevenlabs/react";
import { EN_NUBE } from "@/lib/hermes";
import { ThemeProvider } from "@/state/ThemeProvider";
import { VoiceBusyProvider } from "@/components/VoiceBusyContext";
import { HermesDataProvider } from "@/state/HermesDataProvider";
import { AgentEventsProvider } from "@/state/AgentEventsProvider";
import { OrchestratorProvider } from "@/state/OrchestratorProvider";
import { DashboardProvider } from "@/state/DashboardProvider";
import { WorkspaceProvider } from "@/state/WorkspaceContext";
import { VidaProvider } from "@/state/VidaProvider";
import { EstudioProvider } from "@/state/EstudioProvider";
import { LiveMeetingProvider } from "@/state/LiveMeetingProvider";
import { FrentesProvider } from "@/state/FrentesProvider";
import { DictationProvider } from "@/state/DictationProvider";
import { JuntasProvider } from "@/state/JuntasProvider";
import { ClassPipProvider } from "@/components/live/ClassPip";
import { GestureControlProvider } from "@/state/GestureControlProvider";
import { UiHandsProvider } from "@/state/UiHandsProvider";
import { DocViewerProvider } from "@/components/DocViewer";
import { SignActionsBridge } from "@/components/gestures/SignActionsBridge";
import { SignsPanel } from "@/components/gestures/SignsPanel";
import { AppShell } from "@/components/shell/AppShell";
import { BootGate } from "@/components/boot/BootGate";

/**
 * Árbol ÚNICO de providers de toda la app (vive en el layout, persiste entre
 * navegaciones):
 *  - ThemeProvider         → apariencia (sistema/claro/oscuro) en <html data-theme>
 *  - ConversationProvider  → la llamada de voz sobrevive al cambiar de vista
 *  - VoiceBusyProvider     → transcript/artefactos/scope compartidos
 *  - HermesDataProvider    → poll único de stats+proyectos+memorias (10s)
 *  - AgentEventsProvider   → SSE único del bus de actividad
 *  - WorkspaceProvider     → tab central, foco de proyecto, sesión de Claude
 *  - VidaProvider          → poll único de finanzas+hábitos (Finanzas·Hábitos·Inglés)
 *  - EstudioProvider       → poll único del pipeline de contenido (ESTUDIO)
 *  - LiveMeetingProvider   → junta EN VIVO (mic + WS): sobrevive a navegar
 *  - FrentesProvider       → agentes por frente: lista, conversación y turnos en curso
 *  - DictationProvider     → dictado (⌥Espacio): un solo motor para toda la app
 *  - JuntasProvider        → empezar/agregar una junta y cuál acta está abierta
 *  - ClassPipProvider      → ventanita flotante de la clase de inglés (una sola)
 *  - GestureControlProvider→ control por gestos (webcam → cursor del sistema)
 *  - UiHandsProvider       → manos sobre la UI (cursor de mano + clic + scroll)
 *  - DocViewerProvider     → visor global de docs .md del vault
 *  - SignActionsBridge + SignsPanel → señas de mano (acciones de dashboard + panel)
 *  - BootGate              → cortina de arranque (BootLoader) sobre el AppShell;
 *                            lee online/snapshot/connected y se desmonta al cargar
 * AppShell monta header + vistas (Orquestador·Finanzas·Hábitos·Inglés·Agenda)
 * y las alterna con CSS.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
    <ConversationProvider>
      <VoiceBusyProvider>
        <HermesDataProvider>
          <AgentEventsProvider>
            <OrchestratorProvider>
              <DashboardProvider>
                <WorkspaceProvider>
                  <VidaProvider>
                    <EstudioProvider>
                    <LiveMeetingProvider>
                    <FrentesProvider>
                    <DictationProvider>
                    <JuntasProvider>
                    <ClassPipProvider>
                      <GestureControlProvider>
                        <UiHandsProvider>
                          <DocViewerProvider>
                            {/* Señas de mano: ejecutor de acciones de dashboard +
                                panel de configuración, para TODAS las rutas. */}
                            <SignActionsBridge />
                            <SignsPanel />
                            {/* La cortina espera datos que en la nube no existen. */}
                            {EN_NUBE ? <AppShell>{children}</AppShell> : <BootGate><AppShell>{children}</AppShell></BootGate>}
                          </DocViewerProvider>
                        </UiHandsProvider>
                      </GestureControlProvider>
                    </ClassPipProvider>
                    </JuntasProvider>
                    </DictationProvider>
                    </FrentesProvider>
                    </LiveMeetingProvider>
                    </EstudioProvider>
                  </VidaProvider>
                </WorkspaceProvider>
              </DashboardProvider>
            </OrchestratorProvider>
          </AgentEventsProvider>
        </HermesDataProvider>
      </VoiceBusyProvider>
    </ConversationProvider>
    </ThemeProvider>
  );
}
