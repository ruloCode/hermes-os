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
  panel: <><rect x="3.5" y="5" width="17" height="14" rx="2.5" /><path d="M9 5v14" /></>,
  cuadricula: <><rect x="4.5" y="4.5" width="6" height="6" rx="1.2" /><rect x="13.5" y="4.5" width="6" height="6" rx="1.2" /><rect x="4.5" y="13.5" width="6" height="6" rx="1.2" /><path d="M16.5 13.5v6M13.5 16.5h6" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  puntos: <><circle cx="6" cy="12" r=".9" /><circle cx="12" cy="12" r=".9" /><circle cx="18" cy="12" r=".9" /></>,
  candado: <><rect x="5" y="11" width="14" height="9" rx="2.200" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  cerrar: <path d="M6 6l12 12M18 6 6 18" />,
  bien: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  abajo: <path d="m7 10 5 5 5-5" />,
  sigue: <path d="m9 6 6 6-6 6" />,
  personas: <><circle cx="9" cy="8.5" r="3.3" /><path d="M3 19.5a6 6 0 0 1 12 0M15.8 5.4a3.3 3.3 0 0 1 0 6.2M17.8 14.2a6 6 0 0 1 3.2 5.3" /></>,
  servidor: <><rect x="4" y="4.5" width="16" height="6.5" rx="2" /><rect x="4" y="13" width="16" height="6.5" rx="2" /><path d="M7.5 7.75h.01M7.5 16.25h.01M12 7.75h4.5M12 16.25h4.5" /></>,
  nube: <path d="M7 18.500a4.500 4.500 0 0 1-.6-8.960 6 6 0 0 1 11.500 1.500A3.750 3.750 0 0 1 17.250 18.500z" />,
  luz: <><path d="M9 17.5h6M10 20.5h4" /><path d="M8.8 14.5a6 6 0 1 1 6.4 0c-.6.4-.7.9-.7 1.5h-5c0-.6-.1-1.1-.7-1.5z" /></>,
  tv: <><rect x="3.5" y="5" width="17" height="11.5" rx="2" /><path d="M9 20h6" /></>,
  copiar: <><rect x="8.5" y="8.5" width="11" height="11" rx="2.2" /><path d="M15.5 8.5V6.7a2.2 2.2 0 0 0-2.2-2.2H6.7a2.2 2.2 0 0 0-2.2 2.2v6.6a2.2 2.2 0 0 0 2.2 2.2h1.8" /></>,
  lapiz: <path d="M5 19h3.5L18.7 8.8a1.8 1.8 0 0 0 0-2.5l-1-1a1.8 1.8 0 0 0-2.5 0L5 15.5zM13.5 7l3.5 3.5" />,
  descargar: <path d="M12 4.5v10.5M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14" />,
  alfinal: <path d="M12 5v14M6 13l6 6 6-6" />,
  calendario: <><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  imagen: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="8.7" cy="9.5" r="1.5" /><path d="m4 17 4.8-4.3 3.4 3 3.6-3.7 4.7 4.5" /></>,
  compartir: <path d="M12 15V4M8 7.5 12 3.5l4 4M5 12.5v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />,
  comentar: <><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M4 16v2a2 2 0 0 0 2 2h2" /><path d="m12 12 8.5 3-3.8 1.7L15 20.5z" /></>,
  fondo: <><rect x="4" y="4" width="16" height="16" rx="2.5" /><circle cx="12" cy="10.5" r="2.6" /><path d="M7.5 20a4.6 4.6 0 0 1 9 0M4 9l5-5M15 4l5 5" /></>,
  borrador: <path d="m8.5 19.5-4-4a1.8 1.8 0 0 1 0-2.5l8.300-8.300a1.800 1.800 0 0 1 2.500 0l4.500 4.500a1.800 1.800 0 0 1 0 2.500L12 19.500zM8.700 8.900l6.700 6.700M8.500 19.500H20" />,
  tamano: <><rect x="3.5" y="5" width="17" height="14" rx="2.5" /><path d="M3.500 12h6.500a2 2 0 0 1 2 2v5" /></>,
} as const;

export function Icon({ name, size = 18 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
      {PATHS[name]}
    </svg>
  );
}
