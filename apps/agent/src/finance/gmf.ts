/**
 * 4x1000 (GMF): lo que el banco cobra aparte cuando sale plata y el aviso no
 * dice. Va en `tax` del movimiento, así el monto sigue siendo el del aviso (de
 * eso depende reconocer envíos entre cuentas propias) y el saldo sí lo resta.
 * En el mes se ve como UNA fila por cuenta, que se rehace sola.
 *
 * Comprobado contra saldos reales el 30-dic-2026:
 *  - Nu lo cobra en cada envío. En los pagos el aviso ya lo trae sumado. En las
 *    compras con tarjeta no se ha comprobado, así que no se inventa.
 *  - Nequi (depósito de bajo monto) solo sobre lo que pase de 65 UVT de salidas
 *    en el mes. Sus pagos se dictan a mano, por eso cuenta cualquier gasto.
 */
import { env } from "../env.js";
import type { Ledger, LedgerTx } from "./ledger.js";

const RATE = 0.004;
const FREE_UVT = 65;
/** 2027 es la propuesta de la DIAN (nov-2026). Un año sin valor usa el último conocido. */
const UVT: Record<string, number> = { "2026": 52_374, "2027": 55_673 };
const LAST_UVT = UVT[Object.keys(UVT).sort().at(-1)!]!;

const ROW = "gmf:";
export const isTaxRow = (t: { local_key: string }): boolean => t.local_key.startsWith(ROW);
const cents = (n: number) => Math.round(n * 100) / 100;
const sameAccount = (a: LedgerTx, b: LedgerTx) => a.account?.toLowerCase() === b.account?.toLowerCase();

/** Cuánto cobra el banco por sacar `tx`, con lo que ya salió ese mes (`tx` no debe estar en `all`). */
export function taxFor(tx: LedgerTx, all: readonly LedgerTx[], exempt: readonly string[] = env.GMF_EXEMPT): number {
  const account = tx.account?.toLowerCase() ?? "";
  if (tx.kind !== "expense" || tx.currency !== "COP" || isTaxRow(tx) || exempt.includes(account)) return 0;
  if (account === "nu") return tx.source === "notification" && /^(A |Envío)/.test(tx.note ?? "") ? cents(tx.amount * RATE) : 0;
  if (account !== "nequi") return 0;
  const month = tx.occurred_on.slice(0, 7);
  const spent = all
    .filter((t) => t !== tx && !t.voided_at && t.kind === "expense" && t.currency === "COP" && !isTaxRow(t) && sameAccount(t, tx) && t.occurred_on.startsWith(month))
    .reduce((s, t) => s + t.amount, 0);
  const free = Math.max(0, FREE_UVT * (UVT[month.slice(0, 4)] ?? LAST_UVT) - spent);
  return cents(Math.max(0, tx.amount - free) * RATE);
}

/** Rehace las filas «4x1000 de Nu» de cada mes con lo cobrado. No mueven el saldo: ya lo movió cada movimiento. */
export function syncTaxRows(l: Ledger): void {
  const sums = new Map<string, { account: string; day: string; amount: number }>();
  for (const t of l.transactions) {
    if (!t.tax || t.voided_at || !t.account) continue;
    const key = `${ROW}${t.account.toLowerCase()}:${t.occurred_on.slice(0, 7)}`;
    const s = sums.get(key) ?? { account: t.account, day: t.occurred_on, amount: 0 };
    s.amount += t.tax;
    if (t.occurred_on > s.day) s.day = t.occurred_on;
    sums.set(key, s);
  }
  const now = new Date().toISOString();
  for (const row of l.transactions.filter(isTaxRow)) {
    if (!sums.has(row.local_key) && !row.voided_at) row.voided_at = row.updated_at = now;
  }
  for (const [key, s] of sums) {
    const amount = cents(s.amount);
    const row = l.transactions.find((t) => t.local_key === key);
    if (row) {
      if (row.amount !== amount || row.voided_at) row.updated_at = now;
      Object.assign(row, { amount, occurred_on: s.day, voided_at: null });
      continue;
    }
    l.transactions.push({
      id: l.next_id++, local_key: key, kind: "expense", amount, currency: "COP", category: "otros", account: s.account,
      note: `4x1000 de ${s.account[0]!.toUpperCase()}${s.account.slice(1)}`, occurred_on: s.day, occurred_at: null,
      source: "agent", machine: env.MACHINE_NAME, created_at: now, updated_at: now, voided_at: null,
    });
  }
}
