import { Icon } from "@/components/frentes/Icon";
import { LOGOS } from "./logos";

const DIBUJO = { luces: "luz", tv: "tv" } as const;

/** El logo de un conector. Las marcas van sobre blanco en los dos temas: así se ven como son. */
export function Logo({ id, nombre, size = 40 }: { id: string; nombre: string; size?: number }) {
  const marca = LOGOS[id];
  const dibujo = id.startsWith("servidor-") ? "servidor" : DIBUJO[id as keyof typeof DIBUJO];
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size * 0.42 }}
      className={`grid shrink-0 place-items-center border font-semibold ${size > 48 ? "rounded-xl" : "rounded-md"} ${marca ? "border-line bg-white" : "border-line bg-panel-2 text-text"}`}
    >
      {marca ? (
        <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill={marca.color}>
          <path d={marca.d} />
        </svg>
      ) : dibujo ? (
        <Icon name={dibujo} size={size * 0.52} />
      ) : (
        nombre[0].toUpperCase()
      )}
    </span>
  );
}
