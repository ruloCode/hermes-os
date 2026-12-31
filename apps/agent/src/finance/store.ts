/**
 * Store de finanzas personales (movimientos + presupuestos) sobre el libro
 * local (ledger.ts). Idempotencia por local_key determinístico: la MISMA frase
 * el mismo día colisiona a propósito (retry de la voz no duplica) y el caller
 * decide si forzar con allowDuplicate.
 */
import { randomUUID } from "node:crypto";
import type { Budget, Currency, Transaction, TransactionKind, Wallet } from "@hermes/shared";
import { env } from "../env.js";
import { supabase } from "../supabase.js";
import { monthRange, todayBogota } from "../dates.js";
import { applyToWallet, classify, classifyAll, findWallet, learnMerchant, mergeRemote, mutate, readLedger, rulesPending, sha1, type LedgerTx } from "./ledger.js";
import { isTaxRow, syncTaxRows, taxFor } from "./gmf.js";
import { markOwnTransfer } from "./own-transfers.js";

// ── Transacciones ──────────────────────────────────────────────────────

export interface CreateTransactionInput {
  kind: TransactionKind;
  amount: number;
  currency?: Currency;
  category?: string;
  account?: string | null;
  note?: string | null;
  /** default: hoy en Bogotá. */
  occurredOn?: string;
  /** voice | chat | web | agent. */
  source?: string;
  /** rompe la idempotencia (gasto genuinamente repetido el mismo día). */
  allowDuplicate?: boolean;
  /**
   * Clave idempotente propia (avisos del banco: `notif:<huella del aviso>`).
   * Reemplaza la de "misma frase el mismo día": dos compras iguales el mismo
   * día son dos avisos y dos filas; el mismo aviso repetido, una.
   */
  localKey?: string;
  /** Hora real del movimiento (avisos del banco): si es anterior al último saldo fijado, no lo mueve. */
  occurredAt?: Date;
}

/**
 * Crea (o encuentra) una transacción. `deduped=true` significa que ya había un
 * registro idéntico de hoy — el caller (voz/chat) avisa y ofrece repetir con
 * allowDuplicate. Si `account` coincide con una billetera (misma moneda),
 * ajusta su saldo (gasto resta, ingreso suma) y la devuelve en `wallet` para
 * confirmar "queda $X".
 */
export async function createTransaction(
  input: CreateTransactionInput,
): Promise<{ tx: Transaction; deduped: boolean; wallet: Wallet | null } | null> {
  const currency = input.currency ?? "COP";
  const category = (input.category ?? "otros").trim().toLowerCase();
  const occurredOn = input.occurredOn ?? todayBogota();
  const note = input.note?.trim() || null;
  const key = input.localKey ?? sha1(
    "tx",
    input.kind,
    input.amount.toFixed(2),
    currency,
    category,
    occurredOn,
    note ?? "",
    ...(input.allowDuplicate ? [randomUUID()] : []),
  );
  try {
    return await mutate((l) => {
      const found = l.transactions.find((t) => t.local_key === key);
      if (found) return { tx: { ...found }, deduped: true, wallet: null };
      const now = new Date().toISOString();
      const tx: LedgerTx = {
        id: l.next_id++,
        local_key: key,
        kind: input.kind,
        amount: input.amount,
        currency,
        category,
        // Nombre canónico de la billetera si el texto dicho coincide con una.
        account: findWallet(l.wallets, input.account)?.name ?? input.account?.trim() ?? null,
        note,
        occurred_on: occurredOn,
        occurred_at: input.occurredAt?.toISOString() ?? null,
        source: input.source ?? "agent",
        machine: env.MACHINE_NAME,
        created_at: now,
        updated_at: now,
        voided_at: null,
      };
      if (tx.source === "notification" && !markOwnTransfer(tx, l.transactions, env.OWNER_LEGAL_NAME)) classify(l, tx);
      const tax = taxFor(tx, l.transactions);
      if (tax) tx.tax = tax;
      l.transactions.push(tx);
      const wallet = applyToWallet(l, tx, 1);
      if (tax) syncTaxRows(l);
      return { tx: { ...tx }, deduped: false, wallet: wallet && { ...wallet } };
    });
  } catch (e) {
    console.error("[finance] create:", (e as Error).message);
    return null;
  }
}

export async function listTransactions(
  opts: {
    month?: string;
    category?: string;
    kind?: TransactionKind;
    currency?: Currency;
    limit?: number;
  } = {},
): Promise<Transaction[]> {
  const range = opts.month ? monthRange(opts.month) : null;
  const category = opts.category?.toLowerCase();
  return (await readLedger()).transactions
    .filter(
      (t) =>
        !t.voided_at &&
        (!range || (t.occurred_on >= range.from && t.occurred_on < range.to)) &&
        (!category || t.category === category) &&
        (!opts.kind || t.kind === opts.kind) &&
        (!opts.currency || t.currency === opts.currency),
    )
    .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || Date.parse(b.occurred_at ?? b.created_at) - Date.parse(a.occurred_at ?? a.created_at))
    .slice(0, opts.limit ?? 200);
}

export async function updateTransaction(
  id: number,
  patch: Partial<Pick<Transaction, "amount" | "currency" | "category" | "note" | "occurred_on" | "kind" | "account">>,
): Promise<Transaction | null> {
  return mutate((l) => {
    const tx = l.transactions.find((t) => t.id === id);
    if (!tx) return null;
    // Revierte el efecto viejo en la billetera y aplica el nuevo (cambio de monto, tipo o cuenta).
    if (!tx.voided_at) applyToWallet(l, tx, -1);
    const was = `${tx.kind}|${tx.account}|${tx.currency}`;
    if (patch.amount !== undefined) tx.amount = Number(patch.amount);
    if (patch.currency !== undefined) tx.currency = patch.currency;
    // El formulario manda todos los campos: solo es una corrección si la categoría cambió.
    if (patch.category !== undefined && patch.category.toLowerCase() !== tx.category) {
      tx.category = patch.category.toLowerCase();
      learnMerchant(l, tx);
    }
    if (patch.note !== undefined) tx.note = patch.note;
    if (patch.occurred_on !== undefined) tx.occurred_on = patch.occurred_on;
    if (patch.kind !== undefined) tx.kind = patch.kind;
    if (patch.account !== undefined) tx.account = patch.account;
    // El 4x1000 es del envío real: partir el monto en dos no lo cambia, pasarlo a otra cuenta sí.
    if (was !== `${tx.kind}|${tx.account}|${tx.currency}`) tx.tax = taxFor(tx, l.transactions) || undefined;
    tx.updated_at = new Date().toISOString();
    if (!tx.voided_at) applyToWallet(l, tx, 1);
    syncTaxRows(l);
    return { ...tx };
  });
}

/** Anulación soft ("bórrala"): conserva el rastro y devuelve el efecto a la billetera. */
export async function voidTransaction(id: number): Promise<boolean> {
  return mutate((l) => {
    const tx = l.transactions.find((t) => t.id === id);
    if (!tx) return false;
    if (tx.voided_at) return true;
    applyToWallet(l, tx, -1);
    tx.voided_at = tx.updated_at = new Date().toISOString();
    syncTaxRows(l);
    return true;
  });
}

/** Última transacción no anulada de los últimos N minutos (correcciones por voz). */
export async function getRecentTransaction(withinMinutes = 15): Promise<Transaction | null> {
  const since = Date.now() - withinMinutes * 60_000;
  return (
    (await readLedger()).transactions
      .filter((t) => !t.voided_at && !isTaxRow(t) && Date.parse(t.created_at) >= since)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id)[0] ?? null
  );
}

/** Vuelve a clasificar lo automático cuando cambian las reglas de comercios. */
export async function classifyMerchants(): Promise<string | null> {
  if (!rulesPending(await readLedger())) return null;
  return `${await mutate(classifyAll)} movimientos clasificados por comercio`;
}

/**
 * Trae UNA vez lo que solo quedó en Supabase (dictado antes de mudar el libro).
 * Mientras esté bloqueado no hace nada y lo vuelve a intentar el job.
 */
export async function mergeSupabaseOnce(): Promise<string | null> {
  if (!supabase || (await readLedger()).supabase_merged_at) return null;
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("transactions").select("*").order("id").range(from, from + 999);
    if (error || !data) return null;
    rows.push(...data);
    if (data.length < 1000) break;
  }
  const r = await mutate((l) => {
    const out = mergeRemote(l, rows);
    l.supabase_merged_at = new Date().toISOString();
    return out;
  });
  return `${r.added} movimientos traídos de Supabase, ${r.updated} corregidos`;
}

// ── Presupuestos ───────────────────────────────────────────────────────

export async function listBudgets(): Promise<Budget[]> {
  return (await readLedger()).budgets.sort((a, b) => a.category.localeCompare(b.category));
}

export async function setBudget(
  category: string,
  monthlyLimit: number,
  currency: Currency = "COP",
): Promise<Budget | null> {
  return mutate((l) => {
    const name = category.toLowerCase();
    let b = l.budgets.find((x) => x.category === name);
    if (!b) l.budgets.push((b = { id: l.next_id++, category: name, monthly_limit: 0, currency, updated_at: "" }));
    b.monthly_limit = Number(monthlyLimit);
    b.currency = currency;
    b.updated_at = new Date().toISOString();
    return { ...b };
  });
}

export async function deleteBudget(category: string): Promise<boolean> {
  return mutate((l) => {
    l.budgets = l.budgets.filter((b) => b.category !== category.toLowerCase());
    return true;
  });
}
