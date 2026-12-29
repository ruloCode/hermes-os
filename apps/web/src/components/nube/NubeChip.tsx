"use client";

import { useRouter } from "next/navigation";
import { tareaAbierta } from "@hermes/shared";
import { Icon } from "@/components/frentes/Icon";
import { useNube } from "@/lib/nube-api";

/** Solo existe mientras hay algo corriendo o en espera en la nube. */
export function NubeChip({ ancha, alIr }: { ancha: boolean; alIr: () => void }) {
  const foto = useNube();
  const router = useRouter();
  const v = foto.estado === "lista" ? foto.vista : null;
  const n = v?.ok && v.configurada ? v.tareas.filter(tareaAbierta).length : 0;
  if (!n) return null;
  const texto = `${n} ${n === 1 ? "tarea" : "tareas"} en la nube`;
  return (
    <button
      type="button"
      onClick={() => {
        alIr();
        router.push("/nube");
      }}
      aria-label={ancha ? undefined : texto}
      title="Ver lo que corre en la nube"
      className={`flex cursor-pointer items-center gap-2 text-sm text-text transition-colors hover:bg-hover ${ancha ? "h-9 w-full rounded-sm px-2.5" : "relative h-9 w-9 justify-center rounded-full"}`}
    >
      <Icon name="nube" />
      {ancha && <span>{texto}</span>}
      <span aria-hidden className={`pulse-dot h-2 w-2 rounded-full bg-accent-solid ${ancha ? "ml-auto" : "absolute top-1 right-1"}`} />
    </button>
  );
}
