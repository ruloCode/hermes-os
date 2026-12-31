// Cliente de /finance/insights (v6 «finanzas de hoy»). Solo
// lectura. Las rutas responden `{ ok, … | error }` con 200, así que hay TRES
// resultados y la vista los distingue: dato, motivo dicho por el agente y
// agente que no contesta (null).

import type { AntExpense, CategoryDrift, RecurringCharge } from "@hermes/shared";
import { hermesFetch } from "./hermes";

export type FinanceInsightsData =
  | { ok: true; recurring: RecurringCharge[]; ant: AntExpense[]; drift: CategoryDrift[]; asOf: string }
  | { ok: false; error: string };

async function getJson<T>(path: string): Promise<T | null> {
  try {
    const res = await hermesFetch(path);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export const getFinanceInsights = () => getJson<FinanceInsightsData>("/finance/insights");
