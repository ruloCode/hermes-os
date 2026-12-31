// Cliente de la pantalla de Finanzas (agente: finance/debts.ts). Todo lo que se
// muestra lo calcula el agente; aquí solo la simulación del abono corre en vivo.

import type { Debt } from "@hermes/shared";
import { hermesDelete, hermesFetch, hermesGet } from "./hermes";

export interface PendingBill {
  id: string;
  label: string;
  amount: number;
  category: string;
  due: string | null;
  paid_on: string | null;
  debt_id?: string | null;
}
export interface HomeDebt extends Debt {
  payments: { date: string; amount: number }[];
  as_of: string;
}
export interface UnnamedTx {
  id: number;
  amount: number;
  note: string | null;
  account: string | null;
  occurred_on: string;
}
export interface Wish {
  id: string;
  label: string;
  amount: number;
  until: string;
}
export interface FinanceHome {
  today: string;
  next: { title: string; why: string; kind: "bill" | "debt" | "name" | "none"; id: string | null };
  wishes: Wish[];
  /** Lo que sumaron las compras que dejó enfriar y ya no hizo. */
  resisted: number;
  /** Deudas que se pagan con cuotas que ya están entre los pendientes. */
  covered: string[];
  cash: { cop: number; usd: number; usd_in_cop: number | null };
  day: { perDay: number; days: number; short: number; next: string } | null;
  bills: PendingBill[];
  bills_total: number;
  debt_reserve: number;
  paid: PendingBill[];
  debts: HomeDebt[];
  monthly: number | null;
  first_payment: string | null;
  rate_cap: number;
  rate_cap_month: string;
  income: number | null;
  unnamed: { days: number; total: number; count: number; of: number; top: UnnamedTx[] };
}

export const getFinanceHome = () => hermesGet<FinanceHome>("/finance/home");

/** POST que conserva el motivo que da el agente («Saldo: monto inválido»). */
async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await hermesFetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "El agente no pudo guardarlo.");
  return data;
}

export type PayResult = { ok: true; found: boolean } | { ok: false; needs_account: true };
export const payBill = (id: string, account?: string) => post<PayResult>(`/finance/pending/${id}/pay`, { account });
export const payDebt = (id: string, amount: number, account?: string) => post<PayResult>(`/finance/debts/${id}/pay`, { amount, account });
export const addBill = (b: { label: string; amount: number; due: string | null }) => post<PendingBill>("/finance/pending", b);
export const removeBill = (id: string) => hermesDelete<{ ok: boolean }>(`/finance/pending/${id}`);
export const saveDebt = (id: string | null, patch: Partial<Debt>) => post<HomeDebt>(id ? `/finance/debts/${id}` : "/finance/debts", patch);
export const addWish = (label: string, amount: number) => post<Wish>("/finance/wishes", { label, amount });
export const closeWish = (id: string, result: "bought" | "dropped") => post<{ ok: true }>(`/finance/wishes/${id}`, { result });
export const savePace = (monthly: number) => post<{ ok: true }>("/finance/pace", { monthly });
