/**
 * Plata que solo cambió de bolsillo: de Nu a Nequi del mismo dueño llega como
 * un gasto y un ingreso. Contarla inflaría los dos lados del mes, así que va
 * con la categoría `transferencia` (mueve saldos, no cuenta). Dos señales:
 * el banco escribe el nombre del dueño (a veces enmascarado: "Ana***** Per***")
 * o hay salida y entrada iguales entre dos cuentas con minutos de diferencia.
 */
import { TRANSFER_CATEGORY } from "@hermes/shared";
import type { LedgerTx } from "./ledger.js";

const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** ¿La nota ("A Ana***** Per*** (Nequi S)") nombra al dueño? Cada palabra debe calzar, en orden, y al menos dos. */
export function namesOwner(note: string | null | undefined, legalName: string): boolean {
  const m = /^(?:A|De) (.+?)(?: \([^)]*\))?$/.exec(note ?? "");
  const legal = norm(legalName).split(/\s+/).filter(Boolean);
  if (!m || legal.length < 2) return false;
  const words = norm(m[1]!).split(/\s+/).filter(Boolean);
  let i = 0;
  for (const [n, w] of words.entries()) {
    const masked = w.includes("*");
    const head = w.replace(/\*+.*$/, "");
    if (!head) return false;
    while (i < legal.length && !(masked ? legal[i]!.startsWith(head) : legal[i] === head)) i++;
    // El primer nombre tiene que ser el suyo: dos apellidos iguales son un familiar.
    if (i >= legal.length || (n === 0 && i > 0)) return false;
    i++;
  }
  return words.length >= 2;
}

/**
 * Quien deposita en pesos los dólares que el dueño convierte en Ontop. Bamboo se
 * confirmó el 30-dic-2026: sus depósitos llegan segundos después del aviso de
 * Ontop. (Pexto, el anterior, lo reconoce el teléfono en core/BankParser.)
 */
const CONVERTERS = /^De bamboo payment\b/i;

const PAIR_MS = 5 * 60_000;
const DEFAULTS = new Set(["otros", "otros_ingreso"]);
/** Sin pareja aún; una mitad ya reconocida por el nombre sigue esperando la otra. */
const free = (t: LedgerTx) =>
  t.source === "notification" && !t.voided_at && !!t.occurred_at && !t.pair && (DEFAULTS.has(t.category) || t.category === TRANSFER_CATEGORY);

/** La otra mitad de `tx`: mismo monto, sentido contrario, otra cuenta, casi a la vez y sin pareja. La más cercana. */
export function findPair(tx: LedgerTx, all: readonly LedgerTx[]): LedgerTx | null {
  if (!free(tx)) return null;
  const at = Date.parse(tx.occurred_at!);
  const gap = (t: LedgerTx) => Math.abs(Date.parse(t.occurred_at!) - at);
  return (
    all
      .filter(
        (t) =>
          t !== tx && free(t) && t.kind !== tx.kind && t.amount === tx.amount &&
          t.currency === tx.currency && t.account !== tx.account && gap(t) <= PAIR_MS &&
          // Una compra o un retiro nunca es la mitad de una transferencia.
          ![t, tx].some((x) => /^(Compra|Retiro|Pago|Nómina|Devolución)\b/.test(x.note ?? "")),
      )
      .sort((a, b) => gap(a) - gap(b))[0] ?? null
  );
}

/** Marca como transferencia un movimiento recién llegado (y su otra mitad, si está). */
export function markOwnTransfer(tx: LedgerTx, all: readonly LedgerTx[], legalName: string): boolean {
  const pair = findPair(tx, all);
  const own = DEFAULTS.has(tx.category) && (namesOwner(tx.note, legalName) || (tx.kind === "income" && CONVERTERS.test(tx.note ?? "")));
  if (!pair && tx.category !== TRANSFER_CATEGORY && !own) return false;
  tx.category = TRANSFER_CATEGORY;
  if (pair) {
    pair.category = TRANSFER_CATEGORY;
    pair.pair = tx.local_key;
    tx.pair = pair.local_key;
    pair.updated_at = new Date().toISOString();
  }
  return true;
}
