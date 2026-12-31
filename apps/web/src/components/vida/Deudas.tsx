"use client";

// Finanzas · Deudas: cuándo quedan en cero, en qué orden y qué hacer con cada
// una. Mover el abono recalcula la fecha al instante (simulatePayoff, la misma
// lógica con la que responde el asesor).

import { useMemo, useState, type FormEvent } from "react";
import { owed, simulatePayoff, type Debt, type Wallet } from "@hermes/shared";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { payDebt, saveDebt, savePace, type FinanceHome, type HomeDebt } from "@/lib/finance-home-api";
import { FIELD, IconPlus, Progress } from "./kit";
import { PayButton, cop, parseCop, shortDay } from "./PlataHoy";

const STEP = 100_000;
const pct = (n: number) => `${new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 }).format(n)} %`;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="flex min-w-0 flex-col gap-1 text-xs text-text-dim">{label}{children}</label>;
}

function DebtForm({ d, onClose, onDone }: { d: HomeDebt | null; onClose: () => void; onDone: (m: string) => void }) {
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const s = (k: string) => String(f.get(k) ?? "").trim();
    const total = parseCop(s("settle"));
    const patch: Partial<Debt> = {
      name: s("name"),
      rate: s("rate") ? Number(s("rate").replace(",", ".")) : null,
      min: s("min") ? parseCop(s("min")) : null,
      overdue: f.get("overdue") === "on",
      hold: f.get("hold") === "on",
      settle: total > 0 ? { total, due: s("due") || null } : null,
      next: s("next") || null,
      // El saldo solo se manda si cambió: marca la fecha en que se dijo.
      ...(d && parseCop(s("balance")) === Math.round(d.balance) ? {} : { balance: parseCop(s("balance")) }),
    };
    try {
      await saveDebt(d?.id ?? null, patch);
      onClose();
      onDone("Guardado.");
    } catch (err) {
      onDone((err as Error).message);
    }
  };
  const n = (x: number | null | undefined) => (x ? new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 }).format(x) : "");
  return (
    <form onSubmit={submit} className="flex flex-col gap-3 pt-1">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nombre"><input name="name" required defaultValue={d?.name} className={FIELD} /></Field>
        <Field label="Saldo hoy"><input name="balance" required inputMode="numeric" defaultValue={n(d?.balance)} className={FIELD} /></Field>
        <Field label="Tasa efectiva anual (%)"><input name="rate" inputMode="decimal" defaultValue={d?.rate?.toString().replace(".", ",") ?? ""} placeholder="Está en el extracto" className={FIELD} /></Field>
        <Field label="Pago mínimo al mes"><input name="min" inputMode="numeric" defaultValue={n(d?.min)} className={FIELD} /></Field>
        <Field label="Acuerdo: total a pagar"><input name="settle" inputMode="numeric" defaultValue={n(d?.settle?.total)} placeholder="Solo si está por escrito" className={FIELD} /></Field>
        <Field label="Acuerdo: fecha límite"><input name="due" type="date" defaultValue={d?.settle?.due ?? ""} className={FIELD} /></Field>
      </div>
      <Field label="Qué sigue"><input name="next" defaultValue={d?.next ?? ""} className={FIELD} /></Field>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-text">
        <label className="flex items-center gap-2"><input type="checkbox" name="overdue" defaultChecked={d?.overdue} /> Está vencida</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="hold" defaultChecked={d?.hold} /> No abonar sin acuerdo</label>
        <span className="flex-1" />
        <Button size="md" variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button size="md" variant="primary" type="submit">Guardar</Button>
      </div>
    </form>
  );
}

function DebtRow({ d, order, closes, home, wallets, onDone }: {
  d: HomeDebt; order: number; closes: string | null; home: FinanceHome; wallets: Wallet[]; onDone: (m: string) => void;
}) {
  const [mode, setMode] = useState<"none" | "edit" | "pay">("none");
  const [amount, setAmount] = useState("");
  const paid = d.payments.reduce((s, p) => s + p.amount, 0);
  const off = d.settle ? d.balance - d.settle.total : 0;
  const facts = [
    d.rate != null ? `${pct(d.rate)} anual` : "tasa sin confirmar",
    d.min ? `mínimo ${cop(d.min)}` : null,
    closes ? `en cero el ${shortDay(closes, home.today)}` : null,
  ].filter(Boolean);
  return (
    <li className="flex flex-col gap-2.5 rounded-md border border-line bg-panel p-4">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-sm text-text-faint tabular-nums">{order}</span>
        <span className="min-w-0 truncate text-sm font-medium text-text">{d.name}</span>
        {d.overdue && <Badge tone="red">Vencida</Badge>}
        {d.settle && <Badge tone="green">Con acuerdo</Badge>}
        <span className="flex-1" />
        <span className="text-md font-medium text-text tabular-nums">{cop(owed(d))}</span>
      </div>
      <span className="text-xs text-text-dim">{facts.join(" · ")}</span>
      {d.settle && off > 0 && (
        <span className="text-xs text-text-dim">Ahorras {cop(off)} si pagas{d.settle.due ? ` antes del ${shortDay(d.settle.due, home.today)}` : " completo el acuerdo"}.</span>
      )}
      {paid > 0 && <Progress value={paid} max={paid + owed(d)} label={`Pagado de ${d.name}`} />}
      {d.next && <p className="max-w-prose text-sm text-text">{d.next}</p>}
      {mode === "edit" ? (
        <DebtForm d={d} onClose={() => setMode("none")} onDone={onDone} />
      ) : mode === "pay" ? (
        <div className="flex flex-col gap-2">
          {d.hold && <p className="text-sm text-amber">Sin un acuerdo por escrito, este pago cuenta como abono normal y puedes perder el descuento.</p>}
          <div className="flex flex-wrap items-center gap-2">
            <input autoFocus inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Cuánto pagaste" aria-label="Cuánto pagaste" className={`${FIELD} w-40`} />
            <PayButton label="Registrar" wallets={wallets} disabled={!(parseCop(amount) > 0)} onPay={(a) => payDebt(d.id, parseCop(amount), a)} onDone={(m) => { if (m.startsWith("Pagado")) { setMode("none"); setAmount(""); } onDone(m); }} />
            <Button size="sm" variant="ghost" onClick={() => setMode("none")}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button size="sm" onClick={() => setMode("pay")}>Registrar un pago</Button>
          <Button size="sm" variant="ghost" onClick={() => setMode("edit")}>Editar</Button>
        </div>
      )}
    </li>
  );
}

export function Deudas({ home, wallets, onDone }: { home: FinanceHome; wallets: Wallet[]; onDone: (m: string) => void }) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<number | null>(null);
  const open = home.debts.filter((d) => owed(d) > 0);
  const closed = home.debts.filter((d) => owed(d) <= 0);
  const total = open.reduce((s, d) => s + owed(d), 0);
  const monthly = draft ?? home.monthly ?? 0;
  const sim = useMemo(
    () => (monthly > 0 && home.first_payment ? simulatePayoff(open.filter((d) => !home.covered.includes(d.id)), monthly, home.first_payment, home.rate_cap) : null),
    // `home` cambia entero en cada lectura; las deudas salen de ahí.
    [home, monthly],
  );
  /** Sin acuerdo todavía, la plata se aparta: no se abona. */
  const line = (id: string, amount: number) => {
    const d = home.debts.find((x) => x.id === id);
    return `${d?.hold ? "aparta para " : ""}${d?.name ?? ""} ${cop(amount)}`;
  };
  const closes = (id: string) => home.covered.includes(id) ? (home.bills.filter((b) => b.debt_id === id).at(-1)?.due ?? null) : (sim?.end ? (sim.steps.find((s) => s.closed.includes(id))?.date ?? null) : null);
  const max = Math.max(home.income ?? 0, monthly, STEP * 10);
  const guessed = open.some((d) => d.rate == null && !d.settle && !home.covered.includes(d.id));

  if (!home.debts.length) {
    return (
      <section className="flex max-w-xl flex-col gap-3">
        <p className="text-sm text-text-dim">Agrega lo que debes y aquí sale en qué orden pagarlo y cuándo terminas.</p>
        {adding ? <DebtForm d={null} onClose={() => setAdding(false)} onDone={onDone} /> : <Button variant="primary" size="md" className="self-start" onClick={() => setAdding(true)}>Agregar una deuda</Button>}
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-xs text-text-dim">{open.length ? "Quedas en cero" : "Deudas"}</span>
          <span className="text-4xl leading-none font-medium text-text tabular-nums">
            {!open.length ? "En cero" : sim?.end ? shortDay(sim.end, home.today) : monthly > 0 ? "Así no terminas" : "Elige un abono"}
          </span>
          {open.length > 0 && (
            <p className="text-sm text-text-dim">
              Debes {cop(total)}.{sim?.end && sim.interest > 0 && <> Pagarías unos {cop(sim.interest)} de intereses{guessed ? ` (donde no sé la tasa, uso el tope legal: ${pct(home.rate_cap)})` : ""}.</>}
            </p>
          )}
        </div>
        {open.length > 0 && (
          <div className="flex max-w-xl flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor="abono" className="text-sm text-text">Abono al mes</label>
              <span className="text-md font-medium text-text tabular-nums">{cop(monthly)}</span>
            </div>
            <input id="abono" type="range" min={0} max={Math.ceil(max / STEP) * STEP} step={STEP} value={monthly} onChange={(e) => setDraft(Number(e.target.value))} className="w-full cursor-pointer accent-[var(--color-accent)]" />
            <div className="flex min-h-7 flex-wrap items-center justify-between gap-3">
              {home.income != null && <span className="text-xs text-text-dim">Te quedan {cop(Math.max(0, home.income - monthly))} al mes para vivir, de {cop(home.income)} que entran.</span>}
              {draft != null && draft !== home.monthly && draft > 0 && (
                <Button size="sm" variant="primary" onClick={() => void savePace(draft).then(() => { setDraft(null); onDone("Este es tu abono desde ahora."); }, (e: Error) => onDone(e.message))}>Usar este abono</Button>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-text">En este orden</h2>
        <ol className="flex flex-col gap-3">
          {open.map((d, i) => <DebtRow key={d.id} d={d} order={i + 1} closes={closes(d.id)} home={home} wallets={wallets} onDone={onDone} />)}
        </ol>
        {closed.length > 0 && <p className="text-sm text-text-dim">Ya pagaste: {closed.map((d) => d.name).join(", ")}.</p>}
        {adding ? (
          <div className="rounded-md border border-line bg-panel p-4"><DebtForm d={null} onClose={() => setAdding(false)} onDone={onDone} /></div>
        ) : (
          <Button variant="ghost" size="sm" className="-ml-2 self-start" icon={<IconPlus size={12} />} onClick={() => setAdding(true)}>Agregar deuda</Button>
        )}
      </section>

      {sim?.end && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-text">Mes a mes</h2>
          <ul className="flex flex-col divide-y divide-line">
            {sim.steps.slice(0, 12).map((s) => (
              <li key={s.date} className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 py-2.5">
                <span className="w-24 shrink-0 text-sm whitespace-nowrap text-text-dim">{shortDay(s.date, home.today)}</span>
                <span className="min-w-0 flex-1 basis-52 text-sm text-text tabular-nums">
                  {s.paid.map((p) => line(p.id, p.amount)).join(" · ")}
                </span>
                <span className="text-xs text-text-faint tabular-nums">{s.left > 0 ? `quedan ${cop(s.left)}` : "en cero"}</span>
              </li>
            ))}
          </ul>
          {sim.steps.length > 12 && <p className="text-xs text-text-faint">y {sim.steps.length - 12} meses más.</p>}
        </section>
      )}
    </div>
  );
}
