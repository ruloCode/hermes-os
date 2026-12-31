"use client";

// Lo que nadie mira del mes: cargos repetidos, gastos hormiga y desvíos (v6).
// Lo calcula el AGENTE (/finance/insights); aquí solo se pinta. Cada lista
// aparece SOLO si trae algo. El «puedes gastar hoy» vive en PlataHoy.tsx.

import { useEffect, useState, type ReactNode } from "react";
import type { AntExpense, CategoryDrift, Currency, RecurringCharge } from "@hermes/shared";
import { getFinanceInsights, type FinanceInsightsData } from "@/lib/finance-today-api";
import { categoryLabel } from "./categories";
import { money } from "./FinanceSummary";

const MONTHS_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "2026-11-03" → "3 nov". */
function shortDate(d: string): string {
  return `${Number(d.slice(8, 10))} ${MONTHS_SHORT[Number(d.slice(5, 7)) - 1] ?? ""}`;
}

/** "2026-08" → "ago". */
function shortMonth(m: string): string {
  return MONTHS_SHORT[Number(m.slice(5, 7)) - 1] ?? m;
}

/** Montos con centavos cuando es USD (el disponible en dólares no se redondea a favor). */
function amount(n: number, c: Currency): string {
  if (c !== "USD") return money(n, c);
  return `US$${new Intl.NumberFormat("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}`;
}

/** Fila de lista: nombre + cifra a la derecha, contexto debajo; el método en el title. */
function Row({ name, value, context, method }: { name: string; value: string; context: string; method: string }) {
  return (
    <li title={method} className="flex min-w-0 flex-col gap-0.5 py-1.5">
      <div className="flex min-w-0 items-baseline gap-3">
        <span className="min-w-0 flex-1 truncate text-sm text-text">{name}</span>
        <span className="shrink-0 text-sm text-text tabular-nums">{value}</span>
      </div>
      <span className="truncate text-xs text-text-faint">{context}</span>
    </li>
  );
}

function List({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-col">
        <h3 className="text-xs text-text-dim">{title}</h3>
        <span className="text-xs text-text-faint">{hint}</span>
      </div>
      <ul className="flex flex-col divide-y divide-line">{children}</ul>
    </div>
  );
}

const MAX_ROWS = 5;

function Insights({
  recurring,
  ant,
  drift,
}: {
  recurring: RecurringCharge[];
  ant: AntExpense[];
  drift: CategoryDrift[];
}) {
  const lists = [
    recurring.length > 0 && (
      <List key="rec" title="Cargos repetidos" hint="Mismo comercio, monto parecido, un cobro al mes">
        {recurring.slice(0, MAX_ROWS).map((r) => (
          <Row
            key={`${r.currency}|${r.key}|${r.monthly}`}
            name={r.merchant}
            value={`${amount(r.monthly, r.currency)}/mes`}
            context={`${r.months} meses · último ${shortDate(r.lastDate)} · ${amount(r.yearTotal, r.currency)} en el año`}
            method={r.method}
          />
        ))}
      </List>
    ),
    ant.length > 0 && (
      <List key="ant" title="Gastos hormiga" hint={`5 o más compras chicas este mes`}>
        {ant.slice(0, MAX_ROWS).map((a) => (
          <Row
            key={`${a.currency}|${a.key}`}
            name={a.merchant}
            value={amount(a.total, a.currency)}
            context={`${a.count} compras bajo ${amount(a.threshold, a.currency)}`}
            method={a.method}
          />
        ))}
      </List>
    ),
    drift.length > 0 && (
      <List key="drift" title="Desvíos" hint="Por encima de lo habitual a esta altura del mes">
        {drift.slice(0, MAX_ROWS).map((d) => (
          <Row
            key={`${d.currency}|${d.category}`}
            name={categoryLabel(d.category)}
            value={`${amount(d.over, d.currency)} de más`}
            context={`llevas ${amount(d.spent, d.currency)} · lo habitual ${amount(d.expected, d.currency)} (mediana ${d.baseMonths.map(shortMonth).join("–")})`}
            method={d.method}
          />
        ))}
      </List>
    ),
  ].filter(Boolean);

  if (lists.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-medium text-text">Para revisar</h2>
      <div className="@container">
        {/* Una sola lista no se estira a todo el ancho: la cifra se alejaría de su nombre. */}
        <div className={`grid gap-x-10 gap-y-6 ${lists.length === 1 ? "max-w-xl" : "@2xl:grid-cols-2"} ${lists.length > 2 ? "@5xl:grid-cols-3" : ""}`}>
          {lists}
        </div>
      </div>
    </section>
  );
}

/** Lo que hay que revisar del mes. `refreshKey` cambia cuando cambian los movimientos. */
export function FinanceInsights({ refreshKey }: { refreshKey: string }) {
  const [data, setData] = useState<FinanceInsightsData | null>(null);
  useEffect(() => {
    let live = true;
    void getFinanceInsights().then((d) => live && setData(d));
    return () => {
      live = false;
    };
  }, [refreshKey]);
  return data?.ok ? <Insights recurring={data.recurring} ant={data.ant} drift={data.drift} /> : null;
}
