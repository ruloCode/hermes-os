"use client";

// Vista FINANZAS. Abre con lo que se puede HACER, no con el resumen de un mes
// que ya pasó:
//  - Hoy:    cuánto se puede gastar hasta el próximo ingreso, qué pago sigue y
//            los gastos que nadie ha explicado.
//  - Deudas: en qué orden pagarlas y cuándo quedan en cero.
//  - Mes:    cifras, ritmo, movimientos y presupuestos (lo que antes era todo).
// El riel (saldo y asesor) acompaña a las tres. La voz y los avisos del banco
// escriben en los mismos datos.

import { useCallback, useEffect, useRef, useState } from "react";
import { useVidaContext } from "@/state/VidaProvider";
import { ViewHeader } from "@/components/ui/ViewHeader";
import { ScrollArea } from "@/components/ui/ScrollArea";
import { Segmented } from "@/components/ui/Segmented";
import { PanelState } from "@/components/ui/PanelState";
import { RailSection } from "@/components/ui/Rail";
import { useWorkspace } from "@/state/WorkspaceContext";
import { CurrencyToggle, FinanceSummaryPanel, monthLabel } from "@/components/vida/FinanceSummary";
import { WalletsPanel } from "@/components/vida/WalletsPanel";
import { BudgetsPanel } from "@/components/vida/BudgetsPanel";
import { MonthPulse } from "@/components/vida/MonthPulse";
import { TransactionList } from "@/components/vida/TransactionList";
import { AdvisorChat } from "@/components/vida/AdvisorChat";
import { FinanceInsights } from "@/components/vida/FinanceInsights";
import { PlataHoy } from "@/components/vida/PlataHoy";
import { Deudas } from "@/components/vida/Deudas";
import { getFinanceHome, type FinanceHome } from "@/lib/finance-home-api";
import { updateTransaction } from "@/lib/hermes";
import { cerrarCandado } from "@/lib/candado-api";
import { useCandadoFinanzas } from "@/hooks/useCandadoFinanzas";
import { Candado } from "@/components/frentes/Candado";
import { Icon } from "@/components/frentes/Icon";

type Tab = "hoy" | "deudas" | "mes";
const TABS: { value: Tab; label: string }[] = [
  { value: "hoy", label: "Hoy" },
  { value: "deudas", label: "Deudas" },
  { value: "mes", label: "Mes" },
];

/** undefined = cargando · null = el agente no contesta y nunca hubo datos. */
function useFinanceHome(refreshKey: string) {
  const [home, setHome] = useState<FinanceHome | null | undefined>(undefined);
  const load = useCallback(async () => {
    try {
      setHome(await getFinanceHome());
    } catch {
      setHome((h) => h ?? null);
    }
  }, []);
  useEffect(() => {
    void load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, [load, refreshKey]);
  return { home, load };
}

export function FinanzasView() {
  const candado = useCandadoFinanzas();
  if (candado === "mirando") return <PanelState kind="loading" title="Buscando a tu agente" />;
  if (candado === "cerrado") return <Candado frente={{ nombre: "Finanzas" }} />;
  return <Finanzas conClave={candado === "abierto"} />;
}

function Finanzas({ conClave }: { conClave: boolean }) {
  // Riel ocultable (⌥⌘B / botón de la cabecera): sin él, el centro toma todo el ancho.
  const { railOpen } = useWorkspace();
  const vida = useVidaContext();
  const [tab, setTab] = useState<Tab>("hoy");
  const refreshKey = `${vida.transactions.length}|${vida.transactions[0]?.id ?? ""}|${vida.transactions[0]?.amount ?? ""}`;
  const { home, load } = useFinanceHome(refreshKey);
  const [notice, setNotice] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const done = (msg: string) => {
    setNotice(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(""), 6000);
    void load();
    void vida.refresh();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ViewHeader
        title="Finanzas"
        meta={tab === "mes" && vida.summary ? monthLabel(vida.summary.month) : undefined}
        tabs={<Segmented ariaLabel="Sección de finanzas" value={tab} onChange={setTab} options={TABS} />}
        actions={
          <>
            <span role="status" className="text-xs text-text-dim">{notice}</span>
            {tab === "mes" && <CurrencyToggle currency={vida.currency} onCurrency={vida.setCurrency} />}
            {conClave && (
              <button type="button" onClick={cerrarCandado} className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm px-3 text-sm text-text-dim transition-colors hover:bg-hover hover:text-text">
                <Icon name="candado" size={16} />
                Bloquear
              </button>
            )}
          </>
        }
        railToggle
      />

      {/* lg: la fila mide el alto disponible, así las columnas scrollean
          adentro en vez de crecer con los movimientos. */}
      <div className="grid min-h-0 flex-1 grid-cols-12 gap-y-6 lg:gap-x-8 overflow-hidden max-lg:auto-rows-min max-lg:overflow-y-auto lg:grid-rows-[minmax(0,1fr)]">
        <div className={`col-span-12 flex min-h-0 min-w-0 flex-col ${railOpen ? "lg:col-span-7 xl:col-span-8" : "lg:col-span-12"}`}>
          <ScrollArea rail fade="y" className="min-h-0 flex-1 pr-1">
            {tab !== "mes" ? (
              <div className="max-w-3xl pt-1 pb-6">
                {home === undefined && <PanelState kind="loading" title="Leyendo tus cuentas" />}
                {home === null && <PanelState kind="offline" title="El agente no contesta" hint="Tus datos están en la Mac; vuelven cuando el agente arranque." />}
                {home && tab === "hoy" && (
                  <PlataHoy
                    home={home}
                    wallets={vida.wallets}
                    onDone={done}
                    onDebts={() => setTab("deudas")}
                    onName={async (t, category) => done((await updateTransaction(t.id, { category })) ? "Listo, ya tiene nombre." : "No se pudo guardar.")}
                  />
                )}
                {home && tab === "deudas" && <Deudas home={home} wallets={vida.wallets} onDone={done} />}
              </div>
            ) : (
              <div className="flex flex-col gap-10 pt-1 pb-2">
                <FinanceSummaryPanel summary={vida.summary} prevSummary={vida.prevSummary} currency={vida.currency} />

                {/* La dimensión TIEMPO que la composición no da: barras por día. */}
                <section className="flex flex-col gap-3">
                  <h2 className="text-sm font-medium text-text">Ritmo del mes</h2>
                  <MonthPulse transactions={vida.transactions} summary={vida.summary} prevSummary={vida.prevSummary} currency={vida.currency} fx={vida.fx} />
                </section>

                <FinanceInsights refreshKey={refreshKey} />

                {/* La ÚNICA caja del centro: aquí sí hay un objeto que se opera
                    (registrar, filtrar, abrir el detalle de un movimiento). */}
                <section className="flex flex-col gap-3">
                  <h2 className="text-sm font-medium text-text">Movimientos por día</h2>
                  <div className="overflow-hidden rounded-md border border-line bg-panel">
                    <TransactionList transactions={vida.transactions} wallets={vida.wallets} onAdd={vida.addTransaction} onEdit={vida.editTransaction} onVoid={vida.removeTransaction} />
                  </div>
                </section>
              </div>
            )}
          </ScrollArea>
        </div>

        <aside
          aria-label="Contexto"
          className={`col-span-12 flex min-h-0 min-w-0 flex-col border-line lg:col-span-5 lg:border-l lg:pl-6 xl:col-span-4 ${railOpen ? "" : "lg:hidden"}`}
        >
          <ScrollArea rail fade="y" className="min-h-0 flex-1 pr-1">
            <div className="flex min-h-full flex-col gap-8 pt-1">
              <RailSection label="Saldo">
                <WalletsPanel wallets={vida.wallets} fx={vida.fx} onSave={vida.saveWallet} />
              </RailSection>
              {tab === "mes" && (
                <RailSection label="Presupuestos del mes">
                  <BudgetsPanel summary={vida.summary} budgets={vida.budgets} currency={vida.currency} onSave={vida.saveBudget} />
                </RailSection>
              )}
              <RailSection label="Asesor financiero" grow>
                <AdvisorChat online={vida.online} onDataChanged={() => { void vida.refresh(); void load(); }} />
              </RailSection>
            </div>
          </ScrollArea>
        </aside>
      </div>
    </div>
  );
}
