import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, test } from "node:test";

const home = mkdtempSync(join(tmpdir(), "hermes-libro-"));
process.env.HERMES_HOME = home;
process.env.HERMES_OWNER_LEGAL_NAME = "Ana María Pérez Gómez";

const { LEDGER_PATH, emptyLedger, mergeRemote, mutate, readLedger } = await import("./ledger.js");
const { namesOwner } = await import("./own-transfers.js");
const store = await import("./store.js");
const { listWallets, setWalletBalance } = await import("./wallets.js");
const { ingestNotifMovements, validateNotifMovements } = await import("./notifications.js");

assert.ok(LEDGER_PATH.startsWith(home), "los tests nunca tocan el libro real");
beforeEach(() => mutate((l) => void Object.assign(l, emptyLedger())));

const balance = async (n: string) => (await listWallets()).find((w) => w.name === n)?.balance;
/** Sin la fila del 4x1000, que arma el libro. */
const notices = async () => (await readLedger()).transactions.filter((t) => t.source === "notification");
let k = 0;
const notice = (over: Record<string, unknown>) => ({
  key: `app:${(++k).toString(16).padStart(8, "0")}`, kind: "expense", amount: 1000, currency: "COP", account: "nu",
  note: "Compra en TIENDA", occurred_on: "2026-12-30", occurred_at: Date.now(), ...over,
});
const ingest = (...raw: unknown[]) => {
  const v = validateNotifMovements(raw);
  assert.deepEqual(v.rejected, []);
  return ingestNotifMovements(v.items);
};

test("un movimiento mueve el saldo una sola vez aunque el aviso se repita", async () => {
  await setWalletBalance("nu", 10_000);
  const n = notice({ occurred_at: Date.now() + 1000 });
  assert.equal((await ingest(n))[0]?.status, "created");
  assert.equal((await ingest(n))[0]?.status, "duplicate");
  assert.equal(await balance("nu"), 9_000);
});

test("lo anterior al saldo que fijó el dueño cuenta en el mes pero no mueve el saldo", async () => {
  await setWalletBalance("nu", 10_000);
  await ingest(notice({ occurred_at: Date.now() - 86_400_000 }));
  assert.equal(await balance("nu"), 10_000);
  const [tx] = await store.listTransactions({ month: "2026-12" });
  assert.equal(tx?.amount, 1000);
  await store.voidTransaction(tx!.id);
  assert.equal(await balance("nu"), 10_000, "anularlo tampoco");
});

test("corregir y anular devuelven el efecto", async () => {
  await setWalletBalance("nu", 10_000);
  await setWalletBalance("nequi", 0);
  const r = await store.createTransaction({ kind: "expense", amount: 3000, account: "nu", note: "taxi" });
  assert.equal(await balance("nu"), 7_000);
  await store.updateTransaction(r!.tx.id, { amount: 2000, account: "nequi" });
  assert.deepEqual([await balance("nu"), await balance("nequi")], [10_000, -2_000]);
  await store.voidTransaction(r!.tx.id);
  await store.voidTransaction(r!.tx.id);
  assert.equal(await balance("nequi"), 0);
});

test("escrituras a la vez no se pisan", async () => {
  await setWalletBalance("nu", 0);
  await Promise.all(Array.from({ length: 40 }, () => ingest(notice({ kind: "income", amount: 1, note: "De X", occurred_at: Date.now() + 1000 }))));
  assert.equal(await balance("nu"), 40);
  assert.equal(new Set((await readLedger()).transactions.map((t) => t.id)).size, 40);
});

test("la misma frase el mismo día no duplica salvo que se pida", async () => {
  const say = (allowDuplicate?: boolean) => store.createTransaction({ kind: "expense", amount: 5, note: "café", allowDuplicate });
  await say();
  assert.equal((await say())?.deduped, true);
  assert.equal((await say(true))?.deduped, false);
});

test("entre cuentas propias: por nombre enmascarado y por pareja; una compra nunca", async () => {
  assert.ok(namesOwner("A Ana***** Mar***** Per****** Gom****** (Nequi S)", process.env.HERMES_OWNER_LEGAL_NAME!));
  assert.ok(namesOwner("A Ana Maria Perez Gomez", process.env.HERMES_OWNER_LEGAL_NAME!));
  assert.ok(!namesOwner("A Ana***** Mar***** Lop******", process.env.HERMES_OWNER_LEGAL_NAME!));
  assert.ok(!namesOwner("A PER***** GOM******", process.env.HERMES_OWNER_LEGAL_NAME!), "un familiar no es el dueño");
  assert.ok(!namesOwner("A Ana*****", process.env.HERMES_OWNER_LEGAL_NAME!), "un solo nombre no basta");
  assert.ok(!namesOwner("A Ana Perez", ""), "sin nombre configurado no adivina");
  const at = Date.now();
  await ingest(
    notice({ note: "A Luis (Nequi S)", amount: 700, occurred_at: at }),
    notice({ kind: "income", account: "nequi", note: "Recibido por Bre-B", amount: 700, occurred_at: at + 20_000 }),
    notice({ amount: 900, occurred_at: at }),
    notice({ kind: "income", account: "nequi", note: "Recibido por Bre-B", amount: 900, occurred_at: at }),
    notice({ kind: "income", account: "bancolombia", note: "Nómina de EMPRESA", amount: 50 }),
  );
  const cats = (await notices()).map((t) => t.category);
  // La salida ya se reconoció por el nombre: la entrada también tiene que quedar como transferencia, y solo una.
  const own = { note: "A Ana***** Mar***** Per****** Gom****** (Nequi S)", amount: 333, occurred_at: at };
  const entry = { kind: "income", account: "nequi", note: "Recibido por Bre-B", amount: 333, occurred_at: at + 1000 };
  await ingest(notice(own), notice(entry), notice(entry));
  assert.deepEqual((await notices()).slice(-3).map((t) => t.category), ["transferencia", "transferencia", "otros_ingreso"]);
  assert.deepEqual(cats, ["transferencia", "transferencia", "otros", "otros_ingreso", "salario"]);
});

test("lo de Supabase entra una vez, con id propio y sin mover saldos", async () => {
  await setWalletBalance("nu", 100);
  await store.createTransaction({ kind: "expense", amount: 10, account: "nu", note: "a", localKey: "k1" });
  const t = "2020-01-01T00:00:00Z";
  const base = { kind: "expense", currency: "COP", account: "nu", occurred_on: "2026-12-01", source: "voice", created_at: t, updated_at: t, voided_at: null };
  const rows = [
    { ...base, id: 1, local_key: "k1", amount: "10.00", category: "otros", note: "a", updated_at: "2999-01-01T00:00:00Z", voided_at: null, },
    { ...base, id: 1, local_key: "k2", amount: "7.50", category: "mercado", note: "b" },
  ];
  rows[0]!.category = "mercado";
  assert.deepEqual(await mutate((l) => mergeRemote(l, rows)), { added: 1, updated: 1 });
  assert.deepEqual(await mutate((l) => mergeRemote(l, rows)), { added: 0, updated: 0 });
  const l = await readLedger();
  assert.deepEqual(l.transactions.map((x) => [x.category, x.amount]), [["mercado", 10], ["mercado", 7.5]]);
  assert.equal(new Set(l.transactions.map((x) => x.id)).size, 2);
  assert.equal(await balance("nu"), 90);
});

test("un libro dañado no se reemplaza por uno vacío", async () => {
  const ok = readFileSync(LEDGER_PATH, "utf8");
  writeFileSync(LEDGER_PATH, '{"version":1,"trans');
  assert.equal(await store.createTransaction({ kind: "expense", amount: 1 }), null);
  assert.equal(readFileSync(LEDGER_PATH, "utf8"), '{"version":1,"trans');
  writeFileSync(LEDGER_PATH, ok);
});

test("una compra se clasifica por comercio y la corrección del dueño vale para todas las de ese comercio", async () => {
  await ingest(notice({ note: "Compra en UBER*RIDES" }), notice({ note: "Compra en TIENDA RARA 1" }), notice({ note: "Compra en TIENDA RARA 2" }), notice({ note: "A Luis Mora" }));
  const list = async () => (await notices()).map((t) => t.category);
  assert.deepEqual(await list(), ["transporte", "otros", "otros", "otros"]);
  const rara = (await readLedger()).transactions[1]!;
  await store.updateTransaction(rara.id, { category: "otros", note: rara.note });
  assert.equal((await readLedger()).merchants, undefined, "guardar sin cambiar la categoría no enseña nada");
  await store.updateTransaction(rara.id, { category: "ropa" });
  await ingest(notice({ note: "Compra en TIENDA RARA 3" }));
  assert.deepEqual(await list(), ["transporte", "ropa", "ropa", "otros", "ropa"]);
  await store.classifyMerchants();
  assert.deepEqual(await list(), ["transporte", "ropa", "ropa", "otros", "ropa"], "las reglas no pisan al dueño");
});

test("los dólares propios convertidos a pesos suben el saldo pero no son un ingreso", async () => {
  await setWalletBalance("nu", 0);
  const at = Date.now() + 1000;
  await ingest(notice({ kind: "income", note: "De Bamboo Payment Colombia Sas", amount: 500, occurred_at: at }), notice({ kind: "income", note: "De Bamboo Perez", amount: 70, occurred_at: at }));
  assert.deepEqual((await readLedger()).transactions.map((t) => t.category), ["transferencia", "otros_ingreso"]);
  assert.equal(await balance("nu"), 570);
});

test("4x1000 de Nu: baja el saldo en los envíos, no en pagos ni compras, y sale como una sola fila", async () => {
  await setWalletBalance("nu", 5_000_000);
  await setWalletBalance("nequi", 0);
  const at = Date.now() + 1000;
  const [sent] = await ingest(
    notice({ note: "A Luis Mora (Bancolombia)", amount: 2_000_000, occurred_at: at }),
    notice({ note: "A Ana***** Per*** (Nequi S)", amount: 500_000, occurred_at: at }),
    notice({ kind: "income", account: "nequi", note: "Recibido por Bre-B", amount: 500_000, occurred_at: at }),
    notice({ note: "Pago a Acueducto", amount: 1004, occurred_at: at }),
    notice({ note: "Compra en TIENDA", amount: 996, occurred_at: at }),
  );
  assert.equal(await balance("nu"), 5_000_000 - 2_500_000 - 10_000 - 2_000);
  assert.equal(await balance("nequi"), 500_000, "la pareja se sigue reconociendo por el monto del aviso");
  const rows = async () => (await store.listTransactions({ month: "2026-12" })).filter((t) => t.note?.startsWith("4x1000"));
  assert.deepEqual((await rows()).map((t) => [t.note, t.amount]), [["4x1000 de Nu", 10_000]]);
  await store.voidTransaction(sent!.tx!.id);
  assert.equal(await balance("nu"), 5_000_000 - 500_000 - 2_000 - 2_000);
  assert.deepEqual((await rows()).map((t) => t.amount), [2_000]);
});

test("4x1000 de Nequi: solo sobre lo que pasa del tope del mes, también lo dictado", async () => {
  await setWalletBalance("nequi", 10_000_000);
  const top = 65 * 52_374;
  const out = (amount: number, occurredOn: string) => store.createTransaction({ kind: "expense", amount, account: "nequi", note: `pago ${amount}`, occurredOn });
  await out(top - 1000, "2026-12-01");
  assert.equal(await balance("nequi"), 10_000_000 - top + 1000);
  await out(2000, "2026-12-02");
  assert.equal(await balance("nequi"), 10_000_000 - top - 1000 - 4);
  await out(100_000, "2027-01-02");
  assert.equal(await balance("nequi"), 10_000_000 - top - 101_000 - 4, "el mes nuevo arranca de cero");
});

test("4x1000: una cuenta exenta no paga", async () => {
  const { taxFor } = await import("./gmf.js");
  const tx = { kind: "expense", currency: "COP", account: "nu", amount: 1000, source: "notification", note: "A X", occurred_on: "2026-12-30", local_key: "k" };
  assert.deepEqual([taxFor(tx as never, [], []), taxFor(tx as never, [], ["nu"])], [4, 0]);
});
