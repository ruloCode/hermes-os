import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, test } from "node:test";
import { addMonths, checkPurchase, paydays, payoffOrder, perDay, simulatePayoff, type Debt } from "@hermes/shared";

const home = mkdtempSync(join(tmpdir(), "hermes-deudas-"));
process.env.HERMES_HOME = home;
const D = await import("./debts.js");
const { emptyLedger, mutate, readLedger } = await import("./ledger.js");
const { setWalletBalance } = await import("./wallets.js");
const { createTransaction } = await import("./store.js");
const { FINANCE_TOOLS } = await import("./guard.js");
assert.ok(D.DEBTS_PATH.startsWith(home), "los tests nunca tocan las deudas reales");

beforeEach(async () => {
  await mutate((l) => void Object.assign(l, emptyLedger()));
  await D.mutateDebts((b) => void Object.assign(b, { debts: [], pending: [], wishes: [], monthly: null, start: null, bills_month: null }));
});

const debt = (o: Partial<Debt>): Debt => ({ id: "x", name: "X", balance: 1000, rate: 0, min: null, overdue: false, settle: null, hold: false, next: null, ...o });

test("orden: acuerdo, vencida y luego la tasa más alta; una tasa desconocida vale el tope", () => {
  const ids = payoffOrder([debt({ id: "baja", rate: 5 }), debt({ id: "sin", rate: null }), debt({ id: "vencida", overdue: true }), debt({ id: "acuerdo", settle: { total: 5, due: null } }), debt({ id: "cero", balance: 0 })], 28).map((d) => d.id);
  assert.deepEqual(ids, ["acuerdo", "vencida", "sin", "baja"]);
});

test("simulación: mínimos a todas, el resto a una y lo que sobra pasa a la siguiente", () => {
  const s = simulatePayoff([debt({ id: "a", balance: 1500, overdue: true }), debt({ id: "b", balance: 1000, min: 100 })], 1000, "2027-01-30", 28);
  assert.deepEqual(s.steps.map((x) => [x.date, x.left]), [["2027-01-30", 1500], ["2027-02-28", 500], ["2027-03-30", 0]]);
  assert.deepEqual(s.steps[1]!.closed, ["a"]);
  assert.equal(s.end, "2027-03-30");
  assert.equal(s.interest, 0);
});

test("simulación: los intereses suman y un abono que no los cubre no termina nunca", () => {
  const year = simulatePayoff([debt({ balance: 1_000_000, rate: 28.4 })], 1_100_000, "2027-01-30", 28);
  assert.equal(year.interest, Math.round(1_000_000 * (1.284 ** (1 / 12) - 1)));
  assert.equal(simulatePayoff([debt({ balance: 1_000_000, rate: 28.4 })], 1000, "2027-01-30", 28).end, null);
  assert.equal(simulatePayoff([debt({ balance: 1_000_000, rate: 28.4, settle: { total: 500, due: null } })], 500, "2027-01-30", 28).interest, 0);
});

test("fechas: el 30 cae en 28 en febrero y el ingreso de hoy ya pasó", () => {
  assert.deepEqual([addMonths("2026-12-30", 2), addMonths("2027-01-31", 1)], ["2027-02-28", "2027-02-28"]);
  const items = [{ kind: "income", day: 30 }, { kind: "expense", day: 5 }];
  assert.deepEqual(paydays(items, "2026-12-30"), { prev: "2026-12-30", next: "2027-01-30" });
  assert.deepEqual(paydays(items, "2027-02-10"), { prev: "2027-01-30", next: "2027-02-28" });
  assert.equal(paydays([{ kind: "income", day: null }], "2027-01-01"), null);
  assert.deepEqual(perDay(1000, 380, "2026-12-30", "2027-01-30"), { perDay: 20, days: 31, short: 0 });
  assert.deepEqual(perDay(100, 380, "2026-12-30", "2027-01-30"), { perDay: 0, days: 31, short: 280 });
});

const spent = (amount: number, note = "Pago a BANCO") => createTransaction({ kind: "expense", amount, account: "nu", note, allowDuplicate: true });
const count = async () => (await readLedger()).transactions.length;

test("marcar pagado usa el aviso que ya llegó y no lo cuenta dos veces", async () => {
  await setWalletBalance("nu", 1_000_000);
  const one = await D.addPending({ label: "Celular", amount: 100_000 });
  const two = await D.addPending({ label: "Internet", amount: 100_000 });
  await spent(100_400);
  assert.deepEqual(await D.pay("bill", one.id, {}), { ok: true, found: true, amount: 100_000 });
  assert.equal(await count(), 1);
  assert.deepEqual(await D.pay("bill", two.id, {}), { ok: false, needs_account: true }, "el mismo aviso no paga dos cuentas");
  assert.deepEqual(await D.pay("bill", two.id, { account: "nu" }), { ok: true, found: false, amount: 100_000 });
  assert.equal(await count(), 2);
  await assert.rejects(D.pay("bill", two.id, { account: "nu" }), /ya está marcado/);
});

test("abonar baja la deuda; pagar el acuerdo completo la cierra", async () => {
  const d = await D.saveDebt(null, { name: "Tarjeta", balance: 1000, overdue: true, hold: true });
  await D.pay("debt", d.id, { amount: 300, account: "nu" });
  assert.equal((await D.readDebts()).debts[0]!.balance, 700);
  await D.saveDebt(d.id, { settle: { total: 400, due: "2027-01-31" } });
  assert.equal((await D.readDebts()).debts[0]!.hold, false);
  await D.pay("debt", d.id, { amount: 400, account: "nu" });
  const after = (await D.readDebts()).debts[0]!;
  assert.deepEqual([after.balance, after.settle, after.overdue, after.payments.length], [0, null, false, 2]);
  await assert.rejects(D.saveDebt(d.id, { balance: -1 }), D.BadInput);
});

test("sin nombre: solo lo que nadie ha explicado, nunca lo enlazado ni lo clasificado", async () => {
  await spent(500, "A Luis M*** (Nequi)");
  await spent(300, "Regalo de Ana");
  await createTransaction({ kind: "expense", amount: 200, note: "Compra en TIENDA", category: "mercado" });
  const h = await D.financeHome();
  assert.deepEqual([h.unnamed.total, h.unnamed.count, h.unnamed.of], [500, 1, 1000]);
  assert.equal(h.day, null, "sin día de ingreso no se inventa un número");
});

test("el teléfono sin huella tampoco ve las deudas", () => {
  assert.ok(FINANCE_TOOLS.includes("mcp__hermes__get_debt_plan"));
});

test("una cuota pagada baja su deuda y lo ya cubierto por cuotas no se aparta dos veces", async () => {
  const d = await D.saveDebt(null, { name: "Rápido", balance: 200 });
  const a = await D.addPending({ label: "Cuota 1", amount: 100, due: "2027-01-15", debt_id: d.id });
  await D.addPending({ label: "Cuota 2", amount: 100, due: "2027-01-30", debt_id: d.id });
  assert.deepEqual((await D.financeHome("2026-12-30")).covered, [d.id]);
  await D.pay("bill", a.id, { account: "nu" });
  assert.equal((await D.readDebts()).debts[0]!.balance, 100);
  await D.pay("debt", d.id, { amount: 100, account: "nu" });
  assert.equal((await D.readDebts()).pending.filter((x) => !x.paid_on).length, 0, "saldada, no quedan cuotas");
});

test("un solo próximo movimiento: lo que vence, la gestión de una deuda, los nombres o nada", () => {
  const bill = (o: object) => ({ id: "b", label: "Luz", amount: 10, category: "servicios", due: null, paid_on: null, tx_id: null, ...o });
  const h = { today: "2026-12-30", bills: [], debts: [], cop: 100, unnamed: { total: 0, count: 0 }, perDay: 5 };
  const task = debt({ id: "d", name: "Banco", next: "Llama" });
  assert.equal(D.nextMove({ ...h, bills: [bill({ due: "2027-01-02" })], debts: [task] }).kind, "bill");
  assert.equal(D.nextMove({ ...h, bills: [bill({ due: "2027-01-15" })], debts: [task] }).kind, "debt");
  assert.equal(D.nextMove({ ...h, bills: [bill({ due: "2026-12-30", amount: 500 })], unnamed: { total: 9, count: 1 } }).kind, "name", "no manda a pagar lo que no alcanza");
  assert.equal(D.nextMove(h).kind, "none");
});

test("antes de gastar: cabe, espera o no", async () => {
  assert.deepEqual(checkPurchase(10, 310, 31), { verdict: "cabe", perDayAfter: 9, daysUsed: 1 });
  assert.deepEqual(checkPurchase(155, 310, 31), { verdict: "espera", perDayAfter: 5, daysUsed: 15.5 });
  assert.equal(checkPurchase(311, 310, 31).verdict, "no");
  assert.equal(checkPurchase(1, -50, 31).verdict, "no");
  const w = await D.addWish({ label: "Audífonos", amount: 500 });
  await D.closeWish(w.id, "dropped");
  const home = await D.financeHome();
  assert.deepEqual([home.resisted, home.wishes.length], [500, 0]);
  await assert.rejects(D.closeWish(w.id, "x"), D.BadInput);
});
