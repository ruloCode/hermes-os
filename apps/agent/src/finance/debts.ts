/**
 * Deudas y pagos pendientes del dueño (`~/.hermes-os/finance/debts.json`) y la
 * respuesta única de la pantalla de Finanzas (`financeHome`). Los movimientos
 * siguen en el libro: aquí solo se ENLAZAN. Marcar algo como pagado busca antes
 * el aviso que ya llegó, para no contar el mismo pago dos veces.
 */
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { checkPurchase, isTransfer, moneyText, paydays, payoffOrder, perDay, owed, simulatePayoff, type Debt } from "@hermes/shared";
import { addDays, todayBogota } from "../dates.js";
import { HERMES_HOME } from "../home.js";
import { getUsdCopRate } from "./fx.js";
import { isTaxRow } from "./gmf.js";
import { readLedger, type Ledger, type LedgerTx } from "./ledger.js";
import { filePlanStore } from "./plan.js";
import { createTransaction } from "./store.js";

export interface DebtPayment { date: string; amount: number; tx_id: number }
export interface StoredDebt extends Debt { payments: DebtPayment[]; as_of: string }
export interface PendingBill {
  id: string;
  label: string;
  amount: number;
  category: string;
  due: string | null;
  paid_on: string | null;
  tx_id: number | null;
  /** Cuota de una deuda: pagarla también baja ese saldo. */
  debt_id?: string | null;
}
/** Algo que quiere comprar y dejó enfriar. */
export interface Wish { id: string; label: string; amount: number; created_at: string; until: string; result: "bought" | "dropped" | null }
export interface DebtBook {
  version: 1;
  /** Tasa de usura vigente (E.A. %): la que se asume cuando no se sabe la de una deuda. */
  rate_cap: number;
  rate_cap_month: string;
  /** Cuánto abona a deudas por mes y desde qué ingreso. */
  monthly: number | null;
  start: string | null;
  debts: StoredDebt[];
  pending: PendingBill[];
  wishes?: Wish[];
  /** Último mes cuyos pagos fijos ya se trajeron del plan. */
  bills_month: string | null;
}

export const DEBTS_PATH = join(HERMES_HOME, "finance", "debts.json");
const empty = (): DebtBook => ({ version: 1, rate_cap: 28.4, rate_cap_month: "2027-01", monthly: null, start: null, debts: [], pending: [], bills_month: null });

export async function readDebts(): Promise<DebtBook> {
  let raw: string;
  try {
    raw = await readFile(DEBTS_PATH, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return empty();
    throw e;
  }
  const b = JSON.parse(raw) as DebtBook;
  if (b.version !== 1 || !Array.isArray(b.debts) || !Array.isArray(b.pending)) throw new Error(`Libro de deudas ilegible: ${DEBTS_PATH}`);
  return b;
}

let queue: Promise<unknown> = Promise.resolve();
/** En serie y con rename, como el libro. Si `fn` lanza, no se escribe. */
export function mutateDebts<T>(fn: (b: DebtBook) => T | Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const b = await readDebts();
    const out = await fn(b);
    await mkdir(dirname(DEBTS_PATH), { recursive: true });
    const tmp = `${DEBTS_PATH}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(b, null, 2) + "\n", { mode: 0o600 });
    await rename(tmp, DEBTS_PATH);
    return out;
  });
  queue = run.catch(() => undefined);
  return run;
}

export class BadInput extends Error {}
const positive = (x: unknown, what: string): number => {
  const n = Number(x);
  if (!Number.isFinite(n) || n <= 0 || n > 1e11) throw new BadInput(`${what}: monto inválido`);
  return n;
};
const orNull = (x: unknown, what: string, max = 1e11): number | null => {
  if (x == null || x === "") return null;
  const n = Number(x);
  if (!Number.isFinite(n) || n < 0 || n > max) throw new BadInput(`${what} inválido`);
  return n;
};
const day = (x: unknown): string | null => {
  if (x == null || x === "") return null;
  if (typeof x !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(x) || Number.isNaN(Date.parse(x))) throw new BadInput("Fecha inválida");
  return x;
};
const label = (x: unknown): string => {
  const s = typeof x === "string" ? x.trim().slice(0, 80) : "";
  if (!s) throw new BadInput("Falta el nombre");
  return s;
};

export function saveDebt(id: string | null, p: Record<string, unknown>): Promise<StoredDebt> {
  return mutateDebts((b) => {
    let d = b.debts.find((x) => x.id === id);
    if (id && !d) throw new BadInput("Esa deuda no existe");
    const fresh: StoredDebt = d ? { ...d } : { id: randomUUID().slice(0, 8), name: "", balance: 0, rate: null, min: null, overdue: false, settle: null, hold: false, next: null, payments: [], as_of: "" };
    if (!d || p.name !== undefined) fresh.name = label(p.name);
    if (!d || p.balance !== undefined) {
      fresh.balance = positive(p.balance, "Saldo");
      fresh.as_of = todayBogota();
    }
    if (p.rate !== undefined) fresh.rate = orNull(p.rate, "Tasa", 200);
    if (p.min !== undefined) fresh.min = orNull(p.min, "Pago mínimo");
    if (p.overdue !== undefined) fresh.overdue = p.overdue === true;
    if (p.hold !== undefined) fresh.hold = p.hold === true;
    if (p.next !== undefined) fresh.next = typeof p.next === "string" && p.next.trim() ? p.next.trim().slice(0, 300) : null;
    if (p.settle !== undefined) {
      const s = p.settle as { total?: unknown; due?: unknown } | null;
      fresh.settle = s ? { total: positive(s.total, "Acuerdo"), due: day(s.due) } : null;
      if (fresh.settle) fresh.hold = false;
    }
    if (d) Object.assign(d, fresh);
    else b.debts.push((d = fresh));
    return d;
  });
}

export function addPending(p: Record<string, unknown>): Promise<PendingBill> {
  return mutateDebts((b) => {
    const bill: PendingBill = {
      id: randomUUID().slice(0, 8), label: label(p.label), amount: positive(p.amount, "Pago"),
      category: typeof p.category === "string" && p.category ? p.category.slice(0, 40) : "servicios", due: day(p.due), paid_on: null, tx_id: null,
      debt_id: typeof p.debt_id === "string" && b.debts.some((d) => d.id === p.debt_id) ? p.debt_id : null,
    };
    b.pending.push(bill);
    return bill;
  });
}

export const removePending = (id: string): Promise<boolean> =>
  mutateDebts((b) => {
    const n = b.pending.length;
    b.pending = b.pending.filter((x) => x.id !== id);
    return b.pending.length < n;
  });

export const setPace = (monthly: unknown, start?: unknown): Promise<void> =>
  mutateDebts((b) => {
    b.monthly = positive(monthly, "Abono mensual");
    if (start !== undefined) b.start = day(start);
  });

// ── Pagar ──────────────────────────────────────────────────────────────

const linked = (b: DebtBook) => new Set([...b.pending.map((x) => x.tx_id), ...b.debts.flatMap((d) => d.payments.map((p) => p.tx_id))]);

/** El gasto ya registrado que corresponde a este pago: monto casi igual (4x1000), última semana, sin enlazar. */
export function findPaid(l: Ledger, b: DebtBook, amount: number, today: string): LedgerTx | null {
  const used = linked(b);
  const from = addDays(today, -7);
  return (
    l.transactions
      .filter((t) => t.kind === "expense" && t.currency === "COP" && !t.voided_at && !isTaxRow(t) && !used.has(t.id) && t.occurred_on >= from && Math.abs(t.amount - amount) <= amount * 0.005)
      .sort((x, y) => Math.abs(x.amount - amount) - Math.abs(y.amount - amount) || y.id - x.id)[0] ?? null
  );
}

export type PayResult = { ok: true; found: boolean; amount: number } | { ok: false; needs_account: true };

/** Marca un pendiente o abona a una deuda. Sin aviso que calce y sin cuenta, pregunta la cuenta. */
export function pay(kind: "bill" | "debt", id: string, p: { amount?: unknown; account?: unknown }): Promise<PayResult> {
  return mutateDebts(async (b): Promise<PayResult> => {
    const bill = kind === "bill" ? b.pending.find((x) => x.id === id && !x.paid_on) : undefined;
    const debt = b.debts.find((x) => x.id === (kind === "debt" ? id : bill?.debt_id));
    if (!bill && !debt) throw new BadInput("Ese pago no existe o ya está marcado");
    const amount = p.amount == null && bill ? bill.amount : positive(p.amount, "Pago");
    const today = todayBogota();
    const seen = findPaid(await readLedger(), b, amount, today);
    let tx: { id: number; amount: number; occurred_on: string } | null = seen;
    if (!tx) {
      const account = typeof p.account === "string" ? p.account.trim() : "";
      if (!account) return { ok: false, needs_account: true };
      const made = await createTransaction({
        kind: "expense", amount, account, category: bill?.category ?? "otros", source: "web",
        note: bill ? bill.label : `Abono a ${debt!.name}`, allowDuplicate: true,
      });
      if (!made) throw new Error("No se pudo anotar el movimiento");
      tx = made.tx;
    }
    if (bill) Object.assign(bill, { paid_on: tx.occurred_on, tx_id: tx.id });
    // Pagar una deuda aparte de sus cuotas no borra la cuota: se quitan las que ya no deba.
    if (debt) {
      debt.payments.push({ date: tx.occurred_on, amount, tx_id: tx.id });
      // Pagar el acuerdo completo salda todo; un abono suelto solo baja el saldo.
      if (debt.settle && amount >= debt.settle.total) Object.assign(debt, { balance: 0, settle: null, overdue: false, hold: false });
      else {
        debt.balance = Math.max(0, debt.balance - amount);
        if (debt.settle) debt.settle.total -= amount;
      }
      if (debt.balance === 0) {
        debt.overdue = debt.hold = false;
        b.pending = b.pending.filter((x) => x.paid_on || x.debt_id !== debt.id);
      }
    }
    return { ok: true, found: !!seen, amount };
  });
}

// ── Compras en frío ────────────────────────────────────────────────────

const COOL_MS = 24 * 3_600_000;

export function addWish(p: Record<string, unknown>, now = Date.now()): Promise<Wish> {
  return mutateDebts((b) => {
    const w: Wish = { id: randomUUID().slice(0, 8), label: label(p.label), amount: positive(p.amount, "Precio"), created_at: new Date(now).toISOString(), until: new Date(now + COOL_MS).toISOString(), result: null };
    (b.wishes ??= []).push(w);
    return w;
  });
}

export const closeWish = (id: string, result: unknown): Promise<void> =>
  mutateDebts((b) => {
    const w = b.wishes?.find((x) => x.id === id);
    if (!w) throw new BadInput("Esa compra no está en la lista");
    if (result !== "bought" && result !== "dropped") throw new BadInput("Resultado inválido");
    w.result = result;
  });

// ── Un solo próximo movimiento ─────────────────────────────────────────

export interface NextMove { title: string; why: string; kind: "bill" | "debt" | "name" | "none"; id: string | null }
const SOON_DAYS = 3;

/** Qué hacer ahora, UNA cosa: lo que se vence → la deuda que pide una gestión → poner nombre a gastos → nada. */
export function nextMove(h: { today: string; bills: PendingBill[]; debts: Debt[]; cop: number; unnamed: { total: number; count: number }; perDay: number | null }): NextMove {
  const m = (n: number) => moneyText(n, "COP");
  const soon = addDays(h.today, SOON_DAYS);
  const due = h.bills.find((x) => x.due != null && x.due <= soon && x.amount <= h.cop);
  if (due) return { kind: "bill", id: due.id, title: `Paga ${due.label}: ${m(due.amount)}`, why: due.due! < h.today ? "Ya se venció." : due.due === h.today ? "Vence hoy." : `Vence el ${due.due}.` };
  const task = h.debts.find((d) => owed(d) > 0 && d.next);
  if (task) return { kind: "debt", id: task.id, title: task.name, why: task.next! };
  const loose = h.bills.find((x) => x.due == null && x.amount <= h.cop);
  if (loose) return { kind: "bill", id: loose.id, title: `Paga ${loose.label}: ${m(loose.amount)}`, why: "No tiene fecha: mejor salir de eso." };
  if (h.unnamed.count) return { kind: "name", id: null, title: "Ponle nombre a tus gastos más grandes", why: `Hay ${m(h.unnamed.total)} sin explicar.` };
  return { kind: "none", id: null, title: "Hoy no tienes que mover plata", why: h.perDay != null ? `Lo mejor es no pasar de ${m(h.perDay)}.` : "Todo lo pendiente está al día." };
}

// ── La pantalla ────────────────────────────────────────────────────────

const BILL_CATEGORIES = new Set(["vivienda", "servicios", "suscripciones", "salud", "educacion"]);
/** Notas que pone el banco: nadie ha dicho todavía qué fue ese gasto. */
const BANK_NOTE = /^(A |Envío|Transferencia a cuenta|Retiro|Compra)/;
const UNNAMED_DAYS = 30;

export function unnamed(l: Ledger, b: DebtBook, today: string) {
  const used = linked(b);
  const from = addDays(today, -UNNAMED_DAYS + 1);
  const spent = l.transactions.filter((t) => t.kind === "expense" && t.currency === "COP" && !t.voided_at && !isTransfer(t) && t.occurred_on >= from && t.occurred_on <= today);
  const list = spent.filter((t) => t.category === "otros" && !isTaxRow(t) && !used.has(t.id) && BANK_NOTE.test(t.note ?? "")).sort((x, y) => y.amount - x.amount);
  const sum = (xs: LedgerTx[]) => Math.round(xs.reduce((s, t) => s + t.amount, 0));
  return { days: UNNAMED_DAYS, total: sum(list), count: list.length, of: sum(spent), top: list.slice(0, 8).map(({ id, amount, note, account, occurred_on }) => ({ id, amount, note, account, occurred_on })) };
}

export async function financeHome(today = todayBogota()) {
  const plan = await filePlanStore().load();
  const month = addDays(today, 5).slice(0, 7);
  let b = await readDebts();
  // Los fijos del plan entran solos unos días antes de que empiece el mes.
  if (plan.confirmed_at && b.bills_month && b.bills_month < month) {
    await mutateDebts((x) => {
      if (!x.bills_month || x.bills_month >= month) return;
      x.bills_month = month;
      for (const i of plan.items) {
        if (i.kind !== "expense" || i.currency !== "COP" || !BILL_CATEGORIES.has(i.category)) continue;
        x.pending.push({ id: randomUUID().slice(0, 8), label: i.label, amount: i.amount, category: i.category, due: i.day ? `${month}-${String(Math.min(i.day, 28)).padStart(2, "0")}` : null, paid_on: null, tx_id: null });
      }
    });
    b = await readDebts();
  }
  const [l, fx] = await Promise.all([readLedger(), getUsdCopRate()]);
  const sum = (c: string) => l.wallets.filter((w) => w.currency === c).reduce((s, w) => s + w.balance, 0);
  const cop = sum("COP");
  const usd = sum("USD");
  const bills = b.pending.filter((x) => !x.paid_on).sort((x, y) => (x.due ?? "9999").localeCompare(y.due ?? "9999"));
  const pay = paydays(plan.items, today);
  const billsTotal = bills.reduce((s, x) => s + x.amount, 0);
  // Lo de las deudas se aparta desde el ingreso en que arranca el plan, menos lo ya abonado.
  const paidDebt = pay ? b.debts.flatMap((d) => d.payments).filter((p) => p.date >= pay.prev).reduce((s, p) => s + p.amount, 0) : 0;
  // Lo que ya tiene cuotas entre los pendientes sale de ahí: no se aparta ni se simula dos veces.
  const covered = b.debts.filter((d) => owed(d) > 0 && bills.filter((x) => x.debt_id === d.id).reduce((s, x) => s + x.amount, 0) >= owed(d) - 1).map((d) => d.id);
  const total = b.debts.filter((d) => !covered.includes(d.id)).reduce((s, d) => s + owed(d), 0);
  const debtReserve = pay && b.monthly && b.start && pay.prev >= b.start ? Math.min(total, Math.max(0, b.monthly - paidDebt)) : 0;
  const inCop = (i: { amount: number; currency: string }) => (i.currency === "USD" ? (fx ? i.amount * fx.rate : null) : i.amount);
  const incomes = plan.items.filter((i) => i.kind === "income").map(inCop);
  const income = incomes.length && incomes.every((x) => x != null) ? Math.round(incomes.reduce<number>((s, x) => s + x!, 0)) : null;
  const debts = [...payoffOrder(b.debts, b.rate_cap), ...b.debts.filter((d) => owed(d) <= 0)] as StoredDebt[];
  debts.sort((x, y) => Number(covered.includes(y.id)) - Number(covered.includes(x.id)));
  const spend = pay ? perDay(cop, billsTotal + debtReserve, today, pay.next) : null;
  const loose = unnamed(l, b, today);
  const wishes = b.wishes ?? [];
  return {
    today,
    next: nextMove({ today, bills, debts, cop, unnamed: loose, perDay: spend?.perDay ?? null }),
    wishes: wishes.filter((w) => !w.result),
    resisted: wishes.filter((w) => w.result === "dropped").reduce((s, w) => s + w.amount, 0),
    covered,
    cash: { cop, usd, usd_in_cop: fx ? Math.round(usd * fx.rate) : null },
    day: pay && spend ? { ...spend, next: pay.next } : null,
    bills, bills_total: billsTotal, debt_reserve: debtReserve,
    paid: b.pending.filter((x) => x.paid_on && x.paid_on >= addDays(today, -30)),
    debts,
    monthly: b.monthly, first_payment: b.start && b.start >= today ? b.start : (pay?.next ?? null),
    rate_cap: b.rate_cap, rate_cap_month: b.rate_cap_month,
    income,
    unnamed: loose,
  };
}
export type FinanceHome = Awaited<ReturnType<typeof financeHome>>;

/** Lo mismo, en texto, para el asesor y la voz. */
export async function debtPlanText(): Promise<string> {
  const h = await financeHome();
  const m = (n: number) => moneyText(n, "COP");
  const out: string[] = [`Próximo movimiento (uno solo): ${h.next.title}. ${h.next.why}`];
  if (h.day) out.push(`Hasta el próximo ingreso (${h.day.next}, ${h.day.days} días) puede gastar ${m(h.day.perDay)} al día, ya apartados ${m(h.bills_total + h.debt_reserve)}.${h.day.short ? ` Le faltan ${m(h.day.short)}.` : ""}`);
  for (const x of h.bills) out.push(`Pendiente: ${x.label}, ${m(x.amount)}${x.due ? `, vence ${x.due}` : ""}.`);
  const open = h.debts.filter((d) => owed(d) > 0);
  if (!open.length) return [...out, "No hay deudas registradas."].join("\n");
  out.push(`Debe ${m(open.reduce((s, d) => s + owed(d), 0))} en total. Orden de pago:`);
  for (const d of open) out.push(`- ${d.name}: ${m(d.balance)}${d.settle ? `, acuerdo por ${m(d.settle.total)}${d.settle.due ? ` hasta ${d.settle.due}` : ""}` : ""}${d.overdue ? ", vencida" : ""}${d.hold ? ", NO abonar sin acuerdo escrito" : ""}${d.next ? `. Sigue: ${d.next}` : ""}`);
  if (h.monthly && h.first_payment) {
    const s = simulatePayoff(open.filter((d) => !h.covered.includes(d.id)), h.monthly, h.first_payment, h.rate_cap);
    out.push(s.end ? `Abonando ${m(h.monthly)} al mes desde ${h.first_payment}, termina el ${s.end} (intereses estimados ${m(s.interest)}; tasas sin confirmar al tope legal de ${h.rate_cap} %).` : `Con ${m(h.monthly)} al mes no termina de pagar.`);
  }
  if (h.unnamed.count) out.push(`En ${h.unnamed.days} días hay ${m(h.unnamed.total)} en ${h.unnamed.count} gastos sin decir qué fueron.`);
  return out.join("\n");
}

/** ¿Cabe esta compra?, en texto. Las compras que no caben se ofrecen para mañana, no se prohíben. */
export async function purchaseText(amount: number, what: string): Promise<string> {
  const h = await financeHome();
  const m = (n: number) => moneyText(n, "COP");
  if (!h.day) return "No puedo decirlo: falta el día del próximo ingreso en el plan.";
  const c = checkPurchase(amount, h.cash.cop - h.bills_total - h.debt_reserve, h.day.days);
  if (c.verdict === "cabe") return `${what}: cabe en lo de hoy (${m(h.day.perDay)} al día).`;
  if (c.verdict === "no") return `${what}: no. Son ${m(amount)} y saldría de la plata apartada para pagos. Puede gastar ${m(h.day.perDay)} al día hasta el ${h.day.next}.`;
  return `${what}: que espere 24 horas. Son ${m(amount)}, ${c.daysUsed} días de su gasto; quedaría en ${m(c.perDayAfter)} al día hasta el ${h.day.next}. Ofrécele dejarla en la lista de espera de Finanzas.`;
}
