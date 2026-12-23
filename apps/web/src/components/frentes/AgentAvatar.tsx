"use client";

import type { FrenteAvatar } from "@hermes/shared";

/** La cara de cada agente: una figura con ojos. Forma Y color, para no depender solo del color. */
export function AgentAvatar({ kind, size = 44 }: { kind: FrenteAvatar; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" aria-hidden className="shrink-0">
      {kind === "rombo" && <rect x="8" y="8" width="28" height="28" rx="8" transform="rotate(45 22 22)" className="fill-chart-2" />}
      {kind === "hexagono" && <path d="M22 4l15.500 9v18L22 40 6.500 31V13z" strokeWidth="3" strokeLinejoin="round" className="fill-chart-4 stroke-chart-4" />}
      {kind === "circulo" && <circle cx="22" cy="22" r="18" className="fill-chart-3" />}
      {kind === "pico" && <path d="M22 9l14 25H8z" strokeWidth="8" strokeLinejoin="round" className="fill-text-faint stroke-text-faint" />}
      {kind === "flor" && (
        <g className="fill-chart-5">
          {[0, 72, 144, 216, 288].map((a) => (
            <circle key={a} cx="22" cy="13" r="9" transform={`rotate(${a} 22 22)`} />
          ))}
          <circle cx="22" cy="22" r="10" />
        </g>
      )}
      {kind === "cuadro" && <rect x="5" y="5" width="34" height="34" rx="10" className="fill-accent-solid" />}
      <rect x="15" y={kind === "pico" ? 22 : 18} width="4" height="8" rx="2" className="fill-white" />
      <rect x="25" y={kind === "pico" ? 22 : 18} width="4" height="8" rx="2" className="fill-white" />
    </svg>
  );
}
