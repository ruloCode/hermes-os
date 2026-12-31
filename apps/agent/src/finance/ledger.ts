/**
 * Libro de finanzas: movimientos, billeteras y presupuestos en
 * `~/.hermes-os/finance/ledger.json`. Vive en la Mac para que anotar plata no
 * dependa de un servicio externo (el 24-dic-2026 Supabase respondió 402 y los
 * movimientos dejaron de entrar). Lo respalda la copia diaria (memoria/copia.ts).
 *
 * Todo cambio pasa por `mutate`: en serie, leyendo el archivo de nuevo y
 * escribiéndolo entero con rename, así un movimiento y su saldo quedan juntos.
 * Un archivo dañado LANZA: jamás se reemplaza por uno vacío.
 */
import { createHash } from "node:crypto";
import { mkdir, open, readFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { MERCHANT_RULES_VERSION, merchantCategory, merchantId, type Budget, type Transaction, type Wallet } from "@hermes/shared";
import { HERMES_HOME } from "../home.js";
import { isTaxRow } from "./gmf.js";

export interface LedgerTx extends Transaction {
  local_key: string;
  /** Hora real del movimiento (ISO) si se conoce; si no, manda created_at. */
  occurred_at?: string | null;
  updated_at: string;
  /** local_key de la otra mitad, si fue entre cuentas propias y se vieron las dos. */
  pair?: string;
  /** Quién puso la categoría, si se sabe: una regla se puede recalcular, la del dueño no se toca. */
  category_by?: "rule" | "owner";
  machine?: string | null;
  /** 4x1000 que cobró el banco aparte (gmf.ts): baja el saldo, no cambia `amount`. */
  tax?: number;
}

export interface LedgerWallet extends Wallet {
  local_key: string;
  /** Cuándo dijo el dueño cuánto tenía. Lo ocurrido antes ya está dentro de ese saldo. */
  calibrated_at: string;
}

export interface LedgerBudget extends Budget {
  updated_at: string;
}

export interface Ledger {
  version: 1;
  next_id: number;
  transactions: LedgerTx[];
  wallets: LedgerWallet[];
  budgets: LedgerBudget[];
  /** Cuándo se trajo lo que solo estaba en Supabase; null = falta. */
  supabase_merged_at: string | null;
  /** Comercio → categoría que eligió el dueño. */
  merchants?: Record<string, string>;
  /** Versión de las reglas con que se clasificó lo automático. */
  rules_version?: number;
}

export const LEDGER_PATH = join(HERMES_HOME, "finance", "ledger.json");

export const emptyLedger = (): Ledger => ({ version: 1, next_id: 1, transactions: [], wallets: [], budgets: [], supabase_merged_at: null });

export const sha1 = (...parts: string[]): string => createHash("sha1").update(parts.join("|")).digest("hex");

export async function readLedger(path = LEDGER_PATH): Promise<Ledger> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return emptyLedger();
    throw e;
  }
  const l = JSON.parse(raw) as Ledger;
  if (l.version !== 1 || !Array.isArray(l.transactions) || !Array.isArray(l.wallets) || !Array.isArray(l.budgets))
    throw new Error(`Libro de finanzas ilegible: ${path}`);
  return l;
}

let queue: Promise<unknown> = Promise.resolve();

/** Cambia el libro. Si `fn` lanza, no se escribe nada. */
export function mutate<T>(fn: (l: Ledger) => T, path = LEDGER_PATH): Promise<T> {
  const run = queue.then(async () => {
    const l = await readLedger(path);
    const out = fn(l);
    await mkdir(dirname(path), { recursive: true });
    const tmp = `${path}.${process.pid}.tmp`;
    const fh = await open(tmp, "w", 0o600);
    try {
      await fh.writeFile(JSON.stringify(l) + "\n");
      await fh.sync();
    } finally {
      await fh.close();
    }
    await rename(tmp, path);
    return out;
  });
  queue = run.catch(() => undefined);
  return run;
}

// ── Saldos (puro) ──────────────────────────────────────────────────────

/** "nequi" → billetera por nombre (exacto → contiene). */
export function findWallet<W extends { name: string }>(wallets: readonly W[], name: string | null | undefined): W | null {
  const needle = name?.trim().toLowerCase();
  if (!needle) return null;
  return (
    wallets.find((w) => w.name.toLowerCase() === needle) ??
    wallets.find((w) => w.name.toLowerCase().includes(needle)) ??
    wallets.find((w) => needle.includes(w.name.toLowerCase())) ??
    null
  );
}

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * Aplica (+1) o revierte (-1) un movimiento en su billetera. No toca el saldo
 * si la moneda no cuadra o si el movimiento es ANTERIOR a la última vez que el
 * dueño dijo cuánto tenía: ese saldo ya lo incluye.
 */
export function applyToWallet(l: Ledger, tx: LedgerTx, sign: 1 | -1): LedgerWallet | null {
  if (isTaxRow(tx)) return null;
  const w = findWallet(l.wallets, tx.account);
  if (!w || w.currency !== tx.currency) return null;
  if (Date.parse(tx.occurred_at ?? tx.created_at) < Date.parse(w.calibrated_at)) return null;
  w.balance = cents(w.balance + sign * (tx.kind === "expense" ? -tx.amount - (tx.tax ?? 0) : tx.amount));
  w.updated_at = new Date().toISOString();
  return w;
}

// ── Categoría por comercio ─────────────────────────────────────────────

/** Clasifica un gasto leído de un aviso. No toca lo que eligió el dueño ni las transferencias propias. */
export function classify(l: Ledger, tx: LedgerTx): boolean {
  if (tx.source !== "notification" || tx.kind !== "expense" || tx.category_by === "owner") return false;
  if (tx.category !== "otros" && tx.category_by !== "rule") return false;
  const next = merchantCategory(tx.note, l.merchants);
  if ((next ?? "otros") === tx.category) return false;
  tx.category = next ?? "otros";
  tx.category_by = next ? "rule" : undefined;
  return true;
}

/** El dueño corrigió la categoría: vale para ese comercio, antes y después. Devuelve cuántos más cambió. */
export function learnMerchant(l: Ledger, tx: LedgerTx): number {
  tx.category_by = "owner";
  const key = tx.source === "notification" && tx.kind === "expense" ? merchantId(tx.note) : null;
  if (!key || tx.category === "transferencia") return 0;
  l.merchants = { ...l.merchants, [key]: tx.category };
  return l.transactions.filter((t) => t !== tx && merchantId(t.note) === key && classify(l, t)).length;
}

export const rulesPending = (l: Ledger): boolean => l.rules_version !== MERCHANT_RULES_VERSION;

export function classifyAll(l: Ledger): number {
  l.rules_version = MERCHANT_RULES_VERSION;
  return l.transactions.filter((t) => classify(l, t)).length;
}

// ── Lo que quedó en Supabase ───────────────────────────────────────────

/**
 * Trae filas de Supabase que el libro no tiene (dictadas mientras no se podía
 * leer) y las correcciones más nuevas de las que sí. No mueve saldos: los de
 * aquí ya salieron de la última cifra que dio el dueño.
 */
export function mergeRemote(l: Ledger, rows: ReadonlyArray<Record<string, unknown>>): { added: number; updated: number } {
  const byKey = new Map(l.transactions.map((t) => [t.local_key, t]));
  let added = 0;
  let updated = 0;
  for (const r of rows) {
    const key = typeof r.local_key === "string" ? r.local_key : `supabase:${r.id}`;
    const remote = { ...(r as unknown as LedgerTx), local_key: key, amount: Number(r.amount) };
    const mine = byKey.get(key);
    if (!mine) {
      const tx = { ...remote, id: l.next_id++ };
      l.transactions.push(tx);
      byKey.set(key, tx);
      added++;
      continue;
    }
    // Solo cuenta como corrección si allá la editaron después de crearla.
    const edited = Date.parse(remote.updated_at) - Date.parse(remote.created_at) > 5_000;
    if (edited && Date.parse(remote.updated_at) > Date.parse(mine.updated_at)) {
      const { kind, amount, currency, category, account, note, occurred_on, voided_at, updated_at } = remote;
      Object.assign(mine, { kind, amount, currency, category, account, note, occurred_on, voided_at, updated_at });
      updated++;
    }
  }
  return { added, updated };
}
