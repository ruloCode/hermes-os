/**
 * Finanzas de hoy del lado del agente: junta plan + movimientos + tasa y llama
 * la lógica pura de `@hermes/shared` (finance-today.ts). Es la VERDAD que
 * muestran la web, el teléfono y la tool `get_finance_today`: el teléfono la
 * pinta tal cual, no la recalcula.
 *
 * Solo lectura: no escribe nada.
 */
import {
  antExpenses,
  availableToday,
  categoryDrift,
  recurringCharges,
  type AntExpense,
  type AvailableToday,
  type CategoryDrift,
  type RecurringCharge,
  type TodayFx,
  type TodayMissing,
  type TodayTx,
} from "@hermes/shared";
import { addDays, todayBogota } from "../dates.js";
import { getUsdCopRate } from "./fx.js";
import { readLedger } from "./ledger.js";
import { filePlanStore } from "./plan.js";

/** Historia que se lee: 13 meses alcanzan para «dos meses distintos», los tres de la mediana y el total del año. */
const LOOKBACK_DAYS = 400;

async function loadTxs(today: string): Promise<{ txs: TodayTx[]; error: string | null }> {
  try {
    const from = addDays(today, -LOOKBACK_DAYS);
    const txs = (await readLedger()).transactions
      .filter((t) => !t.voided_at && t.occurred_on >= from && t.occurred_on <= today)
      .sort((a, b) => a.occurred_on.localeCompare(b.occurred_on));
    return { txs, error: null };
  } catch (e) {
    return { txs: [], error: `No se pudieron leer los movimientos: ${(e as Error).message}` };
  }
}

async function loadFx(): Promise<TodayFx | null> {
  const r = await getUsdCopRate();
  return r ? { usdCop: r.rate, asOf: r.as_of } : null;
}

export type FinanceTodayResponse =
  | { ok: true; today: AvailableToday | null; reason?: string; missing?: TodayMissing }
  | { ok: false; error: string };

export async function financeToday(today = todayBogota()): Promise<FinanceTodayResponse> {
  const [plan, { txs, error }, fx] = await Promise.all([filePlanStore().load(), loadTxs(today), loadFx()]);
  if (error) return { ok: false, error };
  const r = availableToday(plan, txs, today, fx);
  return r.ok ? { ok: true, today: r.today } : { ok: true, today: null, reason: r.reason, missing: r.missing };
}

export type FinanceInsightsResponse =
  | { ok: true; recurring: RecurringCharge[]; ant: AntExpense[]; drift: CategoryDrift[]; asOf: string }
  | { ok: false; error: string };

export async function financeInsights(today = todayBogota()): Promise<FinanceInsightsResponse> {
  const { txs, error } = await loadTxs(today);
  if (error) return { ok: false, error };
  return {
    ok: true,
    recurring: recurringCharges(txs, today),
    ant: antExpenses(txs, today.slice(0, 7), today),
    drift: categoryDrift(txs, today),
    asOf: today,
  };
}
