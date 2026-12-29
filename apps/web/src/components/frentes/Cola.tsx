"use client";

// Lo que espera a que el agente termine. Está pegado al campo de texto porque
// todavía se puede corregir; ya en la conversación, no.

import { plural } from "@/lib/fechas";
import { useFrentes } from "@/state/FrentesProvider";
import { Icon } from "./Icon";

const ACCION = "grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-sm text-text-dim transition-colors hover:bg-hover hover:text-text";

export function Cola() {
  const f = useFrentes();
  if (!f.cola.length) return null;
  const corre = !!f.turno && !f.turno.error;
  return (
    <section aria-label="Mensajes en cola" className="mb-2 rounded-xl border border-line-2 bg-panel py-1.5 pr-1.5 pl-4">
      <div className="flex min-h-9 items-center gap-3">
        <h2 className="flex-1 text-sm font-medium text-text-dim">
          {corre ? `${plural(f.cola.length, "mensaje", "mensajes")} en cola` : `Cola en pausa, ${plural(f.cola.length, "mensaje", "mensajes")}`}
        </h2>
        {!corre && (
          <button type="button" onClick={f.seguir} className="mr-1 h-9 cursor-pointer rounded-full bg-text px-4 text-sm font-medium text-bg transition-opacity hover:opacity-85">
            Seguir
          </button>
        )}
      </div>
      <ol className="max-h-44 overflow-y-auto">
        {f.cola.map((m) => (
          <li key={m.id} className="flex items-center gap-1 border-t border-line">
            <span title={m.texto} className="min-w-0 flex-1 truncate py-2 text-sm text-text">
              {m.texto || "Sin texto"}
              {m.adjuntos.length > 0 && <span className="text-text-dim"> ({plural(m.adjuntos.length, "archivo", "archivos")})</span>}
            </span>
            {corre && (
              <button type="button" onClick={() => f.adelantar(m.id)} aria-label="Detener la respuesta y enviar este ya" title="Detener la respuesta y enviar este ya" className={ACCION}>
                <Icon name="enviar" size={16} />
              </button>
            )}
            <button type="button" onClick={() => f.corregir(m.id)} aria-label="Corregir" title="Corregir" className={ACCION}>
              <Icon name="lapiz" size={16} />
            </button>
            <button type="button" onClick={() => f.quitar(m.id)} aria-label="Quitar de la cola" title="Quitar de la cola" className={ACCION}>
              <Icon name="cerrar" size={16} />
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
