// La app de Mac (apps/desktop) deja esto en la página. En el navegador no existe.
interface HermesDesktop {
  /** El agente, a través del puente local de la app. */
  agentUrl?: string;
}

export function desktopApp(): HermesDesktop | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { hermesDesktop?: HermesDesktop }).hermesDesktop ?? null;
}
