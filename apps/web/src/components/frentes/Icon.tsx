"use client";

/** Iconos de línea de la interfaz por agentes: un trazo, mismas puntas. */
const PATHS = {
  buscar: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>,
  mas: <path d="M12 5v14M5 12h14" />,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></>,
  onda: <path d="M4 11v2M8 8v8M12 5v14M16 8v8M20 11v2" />,
  enviar: <path d="M12 19V5M6 11l6-6 6 6" />,
  pausa: <path d="M9 6v12M15 6v12" />,
  seguir: <path d="M8 5.5v13l10.5-6.5z" />,
  parar: <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />,
  volver: <path d="m15 18-6-6 6-6" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  puntos: <><circle cx="6" cy="12" r=".9" /><circle cx="12" cy="12" r=".9" /><circle cx="18" cy="12" r=".9" /></>,
  cerrar: <path d="M6 6l12 12M18 6 6 18" />,
  bien: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  abajo: <path d="m7 10 5 5 5-5" />,
  sigue: <path d="m9 6 6 6-6 6" />,
  personas: <><circle cx="9" cy="8.5" r="3.3" /><path d="M3 19.5a6 6 0 0 1 12 0M15.8 5.4a3.3 3.3 0 0 1 0 6.2M17.8 14.2a6 6 0 0 1 3.2 5.3" /></>,
  servidor: <><rect x="4" y="4.5" width="16" height="6.5" rx="2" /><rect x="4" y="13" width="16" height="6.5" rx="2" /><path d="M7.5 7.75h.01M7.5 16.25h.01M12 7.75h4.5M12 16.25h4.5" /></>,
  luz: <><path d="M9 17.5h6M10 20.5h4" /><path d="M8.8 14.5a6 6 0 1 1 6.4 0c-.6.4-.7.9-.7 1.5h-5c0-.6-.1-1.1-.7-1.5z" /></>,
  tv: <><rect x="3.5" y="5" width="17" height="11.5" rx="2" /><path d="M9 20h6" /></>,
  calendario: <><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
} as const;

export function Icon({ name, size = 18 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
      {PATHS[name]}
    </svg>
  );
}
