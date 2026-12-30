/**
 * Billeteras: el saldo ACTUAL del dueño por cuenta, en el libro local
 * (ledger.ts). Se fija conversacionalmente ("tengo 55 mil en nequi") y se ajusta
 * con cada transacción que indique billetera (gasto resta, ingreso suma).
 * Recalibrar = volver a fijar el saldo: lo ocurrido antes deja de moverlo.
 */
import type { Currency, Wallet } from "@hermes/shared";
import { getUsdCopRate } from "./fx.js";
import { findWallet, mutate, readLedger, sha1 } from "./ledger.js";

export async function listWallets(): Promise<Wallet[]> {
  return (await readLedger()).wallets.sort((a, b) => b.balance - a.balance);
}

/** Fija (o crea) el saldo de una billetera — el recalibre conversacional. */
export async function setWalletBalance(
  name: string,
  balance: number,
  currency: Currency = "COP",
): Promise<Wallet | null> {
  return mutate((l) => {
    const now = new Date().toISOString();
    // Si ya existe (aunque el nombre dicho sea parcial), actualiza ESA.
    let w = findWallet(l.wallets, name);
    if (!w) {
      const canonical = name.trim();
      w = { id: l.next_id++, local_key: sha1("wallet", canonical.toLowerCase()), name: canonical, currency, balance, calibrated_at: now, updated_at: now };
      l.wallets.push(w);
    }
    w.balance = Number(balance);
    w.calibrated_at = w.updated_at = now;
    return { ...w };
  });
}

const fmt = (n: number, c: Currency) =>
  `${c === "USD" ? "US$" : "$"}${new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 }).format(n)}`;

/** Saldo total por moneda + detalle por billetera, como texto para narrar. */
export async function balancesToText(): Promise<string | null> {
  const wallets = await listWallets();
  if (!wallets.length) return null;
  const byCur = (cur: Currency) => wallets.filter((w) => w.currency === cur);
  const parts: string[] = [];
  const cop = byCur("COP");
  const copTotal = cop.reduce((a, w) => a + w.balance, 0);
  if (cop.length) {
    parts.push(`${fmt(copTotal, "COP")} COP (${cop.map((w) => `${w.name} ${fmt(w.balance, "COP")}`).join(" · ")})`);
  }
  const usd = byCur("USD");
  const usdTotal = usd.reduce((a, w) => a + w.balance, 0);
  if (usd.length) {
    parts.push(`${fmt(usdTotal, "USD")} (${usd.map((w) => `${w.name} ${fmt(w.balance, "USD")}`).join(" · ")})`);
  }
  let text = `Saldo actual: ${parts.join(" + ")}.`;
  // Con ambas monedas, el gran total en COP a la TRM del día (si hay tasa).
  if (cop.length && usd.length) {
    const rate = await getUsdCopRate();
    if (rate) {
      text += ` Total combinado: ${fmt(Math.round(copTotal + usdTotal * rate.rate), "COP")} COP al cambio de hoy.`;
    }
  }
  return text;
}
