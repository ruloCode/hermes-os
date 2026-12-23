"use client";

// Uso: cuánto queda del plan y en qué se fue. Son dos fuentes distintas (el
// límite lo dice Claude; el reparto, el registro de Hermes) y cada una falla por
// su lado sin tapar a la otra. Solo porcentajes: el detalle en dólares es /gasto.

import { useCallback, useEffect, useState } from "react";
import { formatPlanReset, type ParteDeUso, type PlanUsage, type PlanWindow, type RepartoDeUso } from "@hermes/shared";
import { PanelState } from "@/components/ui/PanelState";
import { Segmented } from "@/components/ui/Segmented";
import { getPlanUsage, getReparto, type UsageResult } from "@/lib/usage-api";

type Vista = keyof RepartoDeUso;
const VISTAS: { value: Vista; label: string }[] = [
  { value: "agentes", label: "Agente" },
  { value: "tareas", label: "Tarea" },
  { value: "modelos", label: "Modelo" },
];

const pct = (n: number) => (n > 0 && n < 1 ? "< 1 %" : `${Math.round(n)} %`);

export function Uso() {
  const [plan, setPlan] = useState<UsageResult<PlanUsage> | null>(null);
  const [reparto, setReparto] = useState<UsageResult<{ reparto: RepartoDeUso }> | null>(null);
  const [vista, setVista] = useState<Vista>("agentes");

  const pedirPlan = useCallback(() => {
    setPlan(null);
    void getPlanUsage().then(setPlan);
  }, []);
  const pedirReparto = useCallback(() => {
    setReparto(null);
    void getReparto(7).then(setReparto);
  }, []);
  useEffect(() => {
    pedirPlan();
    pedirReparto();
  }, [pedirPlan, pedirReparto]);

  const partes = reparto?.ok ? reparto.data.reparto[vista] : null;

  return (
    <>
      <section aria-label="Límites del plan">
        {!plan ? (
          <div role="status" aria-label="Consultando el plan" className="grid grid-cols-2 gap-10 max-[699px]:grid-cols-1 max-[699px]:gap-8">
            <div className="skeleton h-[108px]" />
            <div className="skeleton h-[108px]" />
          </div>
        ) : plan.ok && plan.data.windows.length ? (
          <div className="grid grid-cols-2 gap-10 max-[699px]:grid-cols-1 max-[699px]:gap-8">
            {[...plan.data.windows].sort((a, b) => Number(b.key === "seven_day") - Number(a.key === "seven_day")).map((w) => (
              <Limite key={w.key} w={w} />
            ))}
          </div>
        ) : (
          <div className="-mx-2">
            <PanelState compact kind="error" title="No se pudo consultar el plan" hint={plan.ok ? plan.data.error : plan.error} retry={pedirPlan} />
          </div>
        )}
      </section>

      <section aria-label="En qué se fue" className="mt-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-md font-semibold text-text">En qué se fue</h3>
            <p className="mt-0.5 text-sm text-text-dim">Últimos 7 días</p>
          </div>
          <Segmented value={vista} options={VISTAS} onChange={setVista} ariaLabel="Repartir por" />
        </div>
        <div className="mt-6">
          {!reparto ? (
            <PanelState kind="loading" title="Leyendo el registro" />
          ) : !reparto.ok ? (
            <div className="-mx-2">
              <PanelState compact kind="error" title="No se pudo leer el registro" hint={reparto.error} retry={pedirReparto} />
            </div>
          ) : partes?.length ? (
            <>
              <ul className="flex flex-col">
                {partes.map((p) => (
                  <Parte key={p.id ?? "sin-agente"} p={p} mayor={partes[0].parte} />
                ))}
              </ul>
              <p className="mt-6 text-sm text-text-dim">
                Es el reparto de lo que gastó Hermes. El límite del plan también lo consumen Claude y Claude Code.
              </p>
            </>
          ) : (
            <PanelState compact kind="empty" title="Hermes no ha usado modelos en estos días." />
          )}
        </div>
      </section>
    </>
  );
}

function Limite({ w }: { w: PlanWindow }) {
  const reinicio = formatPlanReset(w.resetsAt, new Date(), true);
  const alto = w.utilization >= 90;
  return (
    <div>
      <p className="text-sm text-text-dim">{w.label}</p>
      <p className={`mt-1 text-[40px] leading-[48px] font-semibold tracking-tight tabular-nums ${alto ? "text-red" : "text-text"}`}>{pct(w.utilization)}</p>
      <div
        role="progressbar"
        aria-label={w.label}
        aria-valuenow={Math.round(w.utilization)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-3 h-1 overflow-hidden rounded-full bg-selected"
      >
        <div className={`h-full rounded-full ${alto ? "bg-red" : "bg-text"}`} style={{ width: `${w.utilization}%` }} />
      </div>
      {reinicio && <p className="mt-3 text-sm text-text-dim">{reinicio}</p>}
    </div>
  );
}

function Parte({ p, mayor }: { p: ParteDeUso; mayor: number }) {
  return (
    <li className="grid min-h-11 grid-cols-[160px_1fr_56px] items-center gap-4 max-[699px]:grid-cols-[116px_1fr_48px] max-[699px]:gap-3">
      <span className={`truncate text-sm ${p.id === null ? "text-text-dim" : "text-text"}`}>{p.nombre}</span>
      {/* El largo es relativo al mayor: comparar entre filas es lo que se busca. */}
      <span aria-hidden className="h-1.5">
        <span
          className={`block h-full min-w-1 rounded-full ${p.id === null ? "bg-text-faint" : "bg-accent"}`}
          style={{ width: `${(p.parte / mayor) * 100}%` }}
        />
      </span>
      <span className="text-right text-sm text-text-dim tabular-nums">{pct(p.parte * 100)}</span>
    </li>
  );
}
