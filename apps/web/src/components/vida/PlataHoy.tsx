"use client";

// Finanzas · Hoy: UN próximo movimiento, cuánto se puede gastar hasta el
// ingreso, un freno antes de comprar, qué pago sigue y a qué se le fue la plata sin nombre. Cada bloque se puede resolver
// aquí mismo; lo que no pide una decisión hoy vive en «Deudas» o en «Mes».

import { useState, type FormEvent } from "react";
import { checkPurchase, owed, simulatePayoff, type Wallet } from "@hermes/shared";
import { Button } from "@/components/ui/Button";
import { addBill, addWish, closeWish, payBill, removeBill, saveDebt, type FinanceHome, type PayResult, type PendingBill, type UnnamedTx, type Wish } from "@/lib/finance-home-api";
import { EXPENSE_CATEGORIES, categoryLabel } from "./categories";
import { money } from "./FinanceSummary";
import { FIELD, IconCheck, IconPlus, IconX, Progress } from "./kit";

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export const cop = (n: number) => money(n, "COP");
/** "2027-01-30" → "30 ene"; con año si no es el de `today`. */
export function shortDay(d: string, today?: string): string {
  const y = today && d.slice(0, 4) !== today.slice(0, 4) ? ` ${d.slice(0, 4)}` : "";
  return `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1] ?? ""}${y}`;
}
/** Lo que escribe el dueño ("1.250.000") → número. */
export const parseCop = (s: string) => Number(s.replace(/[^\d]/g, ""));

/**
 * «Ya lo pagué». Hermes busca primero el aviso del banco; si no lo ve, pregunta
 * de qué cuenta salió y lo anota.
 */
export function PayButton({ label = "Ya lo pagué", wallets, onPay, onDone, disabled }: {
  label?: string;
  wallets: Wallet[];
  onPay: (account?: string) => Promise<PayResult>;
  onDone: (msg: string) => void;
  disabled?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (account?: string) => {
    setBusy(true);
    try {
      const r = await onPay(account);
      if (!r.ok) return setAsking(true);
      setAsking(false);
      onDone(r.found ? "Pagado. Lo enlacé con el aviso del banco." : `Pagado. Lo anoté en ${account}.`);
    } catch (e) {
      onDone((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (!asking) {
    return <Button size="sm" icon={<IconCheck size={12} />} disabled={busy || disabled} onClick={() => void run()}>{label}</Button>;
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5" role="group" aria-label="Cuenta de la que salió">
      <span className="text-xs text-text-dim">No veo el aviso. ¿De dónde salió?</span>
      {wallets.filter((w) => w.currency === "COP").map((w) => (
        <Button key={w.id} size="xs" disabled={busy} onClick={() => void run(w.name)}>{w.name}</Button>
      ))}
      <Button size="xs" variant="ghost" onClick={() => setAsking(false)}>Cancelar</Button>
    </div>
  );
}

function Bill({ b, today, wallets, onDone }: { b: PendingBill; today: string; wallets: Wallet[]; onDone: (m: string) => void }) {
  const late = b.due != null && b.due < today;
  return (
    <li className="group flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
      <div className="flex min-w-0 flex-1 basis-40 flex-col">
        <span className="truncate text-sm text-text">{b.label}</span>
        <span className={`text-xs ${late ? "text-red" : "text-text-faint"}`}>
          {b.due ? `${late ? "venció" : "vence"} el ${shortDay(b.due, today)}` : "sin fecha"}
        </span>
      </div>
      <span className="text-sm text-text tabular-nums">{cop(b.amount)}</span>
      <PayButton wallets={wallets} onPay={(a) => payBill(b.id, a)} onDone={onDone} />
      <button
        type="button"
        aria-label={`Quitar ${b.label} de la lista`}
        title="Quitar de la lista"
        className="cursor-pointer rounded-xs p-1 text-text-faint transition-colors hover:bg-hover hover:text-text"
        onClick={() => void removeBill(b.id).then(() => onDone(`Quité ${b.label}.`), (e: Error) => onDone(e.message))}
      >
        <IconX size={12} />
      </button>
    </li>
  );
}

function NewBill({ onDone }: { onDone: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      await addBill({ label: String(f.get("label")), amount: parseCop(String(f.get("amount"))), due: String(f.get("due")) || null });
      setOpen(false);
      onDone("Pago agregado.");
    } catch (err) {
      onDone((err as Error).message);
    }
  };
  if (!open) return <Button variant="ghost" size="sm" className="-ml-2 self-start" icon={<IconPlus size={12} />} onClick={() => setOpen(true)}>Agregar pago</Button>;
  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <input name="label" required autoFocus placeholder="Qué es" aria-label="Qué es" className={`${FIELD} min-w-0 flex-1 basis-36`} />
      <input name="amount" required inputMode="numeric" placeholder="Valor" aria-label="Valor" className={`${FIELD} w-32`} />
      <input name="due" type="date" aria-label="Cuándo vence" className={`${FIELD} w-36`} />
      <Button type="submit" size="md" variant="primary">Agregar</Button>
      <Button size="md" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
    </form>
  );
}

const LEVEL = { cabe: "text-green", espera: "text-amber", no: "text-red" } as const;

/** Algo que quiso comprar. Antes de las 24 h solo se puede soltar; después, decidir. */
function WishRow({ w, onDone }: { w: Wish; onDone: (m: string) => void }) {
  const left = Math.ceil((Date.parse(w.until) - Date.now()) / 3_600_000);
  const close = (r: "bought" | "dropped") =>
    void closeWish(w.id, r).then(() => onDone(r === "dropped" ? `Bien. ${cop(w.amount)} que siguen contigo.` : "Listo. El gasto entra solo cuando llegue el aviso del banco."), (e: Error) => onDone(e.message));
  return (
    <li className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
      <div className="flex min-w-0 flex-1 basis-40 flex-col">
        <span className="truncate text-sm text-text">{w.label}</span>
        <span className="text-xs text-text-faint">{left > 0 ? `decides en ${left} h` : "ya pasó un día: ¿todavía lo quieres?"}</span>
      </div>
      <span className="text-sm text-text tabular-nums">{cop(w.amount)}</span>
      <Button size="sm" onClick={() => close("dropped")}>Ya no lo quiero</Button>
      {left <= 0 && <Button size="sm" variant="ghost" onClick={() => close("bought")}>Lo compré</Button>}
    </li>
  );
}

/** El freno: escribe el precio y sale qué le hace a tus días. */
function BeforeBuying({ home, onDone }: { home: FinanceHome; onDone: (m: string) => void }) {
  const [what, setWhat] = useState("");
  const [price, setPrice] = useState("");
  const { day } = home;
  if (!day) return null;
  const amount = parseCop(price);
  const c = amount > 0 ? checkPurchase(amount, home.cash.cop - home.bills_total - home.debt_reserve, day.days) : null;
  const wait = () =>
    void addWish(what.trim() || "Compra", amount).then(() => {
      setWhat("");
      setPrice("");
      onDone("Guardado. Mañana decides.");
    }, (e: Error) => onDone(e.message));
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-medium text-text">Antes de comprar</h2>
      <div className="flex flex-wrap items-center gap-2">
        <input value={what} onChange={(e) => setWhat(e.target.value)} placeholder="Qué quieres comprar" aria-label="Qué quieres comprar" className={`${FIELD} min-w-0 flex-1 basis-44`} />
        <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="numeric" placeholder="Precio" aria-label="Precio" className={`${FIELD} w-32`} />
      </div>
      {c && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2" aria-live="polite">
          <p className="min-w-0 flex-1 basis-60 text-sm text-text-dim">
            <span className={`font-medium ${LEVEL[c.verdict]}`}>{c.verdict === "cabe" ? "Cabe." : c.verdict === "espera" ? "Espera un día." : "No."}</span>{" "}
            {c.verdict === "cabe"
              ? "No pasa de lo que puedes gastar hoy."
              : c.verdict === "espera"
                ? `Se lleva ${c.daysUsed.toLocaleString("es-CO")} días de tu gasto. Quedarías en ${cop(c.perDayAfter)} al día.`
                : "Saldría de la plata que está apartada para tus pagos."}
          </p>
          {c.verdict !== "cabe" && <Button size="sm" variant="primary" onClick={wait}>Decidir mañana</Button>}
        </div>
      )}
      {home.wishes.length > 0 && <ul className="flex flex-col divide-y divide-line">{home.wishes.map((w) => <WishRow key={w.id} w={w} onDone={onDone} />)}</ul>}
      {home.resisted > 0 && <p className="text-sm text-text-dim">Has dejado de gastar <span className="text-text tabular-nums">{cop(home.resisted)}</span> por esperar un día.</p>}
    </section>
  );
}

function Unnamed({ data, onName }: { data: FinanceHome["unnamed"]; onName: (tx: UnnamedTx, category: string) => Promise<void> }) {
  if (!data.count) return null;
  const share = data.of > 0 ? Math.round((data.total / data.of) * 100) : 0;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-medium text-text">¿En qué se fue?</h2>
        <p className="max-w-prose text-sm text-text-dim">
          <span className="text-text tabular-nums">{cop(data.total)}</span> en {data.count} gastos de los últimos {data.days} días no dicen qué fueron
          {share > 0 && <> ({share} % de lo que salió)</>}. Empieza por los más grandes.
        </p>
      </div>
      <ul className="flex flex-col divide-y divide-line">
        {data.top.map((t) => (
          <li key={t.id} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 py-2">
            <div className="flex min-w-0 flex-1 basis-44 flex-col">
              <span className="truncate text-sm text-text" title={t.note ?? undefined}>{t.note}</span>
              <span className="text-xs text-text-faint">{shortDay(t.occurred_on)}{t.account ? ` · ${t.account}` : ""}</span>
            </div>
            <span className="text-sm text-text tabular-nums">{cop(t.amount)}</span>
            <select
              aria-label={`Qué fue: ${t.note}, ${cop(t.amount)}`}
              className={`${FIELD} w-36 cursor-pointer`}
              value=""
              onChange={(e) => void onName(t, e.target.value)}
            >
              <option value="" disabled>¿Qué fue?</option>
              {EXPENSE_CATEGORIES.filter((c) => c !== "otros").map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}
              <option value="transferencia">préstamo o cuenta mía</option>
            </select>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PlataHoy({ home, wallets, onDone, onName, onDebts }: {
  home: FinanceHome;
  wallets: Wallet[];
  onDone: (msg: string) => void;
  onName: (tx: UnnamedTx, category: string) => Promise<void>;
  onDebts: () => void;
}) {
  const { day, today } = home;
  const [method, setMethod] = useState(false);
  const open = home.debts.filter((d) => owed(d) > 0);
  const total = open.reduce((s, d) => s + owed(d), 0);
  const paidOff = home.debts.reduce((s, d) => s + d.payments.reduce((a, p) => a + p.amount, 0), 0);
  const sim = home.monthly && home.first_payment ? simulatePayoff(open.filter((d) => !home.covered.includes(d.id)), home.monthly, home.first_payment, home.rate_cap) : null;
  const move = home.next;
  const moveBill = move.kind === "bill" ? home.bills.find((b) => b.id === move.id) : undefined;
  const reserved = home.bills_total + home.debt_reserve;

  return (
    <div className="flex flex-col gap-10">
      {/* La única caja de arriba: lo que hay que hacer, una cosa a la vez. */}
      <section className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-md border border-line bg-panel p-4">
        <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
          <span className="text-xs text-text-dim">Tu próximo movimiento</span>
          <h2 className="text-md font-medium text-text">{move.title}</h2>
          <p className="max-w-prose text-sm text-text-dim">{move.why}</p>
        </div>
        {moveBill && <PayButton wallets={wallets} onPay={(a) => payBill(moveBill.id, a)} onDone={onDone} />}
        {move.kind === "debt" && move.id && (
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={onDebts}>Ver la deuda</Button>
            <Button size="sm" icon={<IconCheck size={12} />} onClick={() => void saveDebt(move.id, { next: null }).then(() => onDone("Hecho. Este era uno menos."), (e: Error) => onDone(e.message))}>Ya lo hice</Button>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <span className="text-xs text-text-dim">Puedes gastar al día</span>
        {day ? (
          <>
            <span className="text-4xl leading-none font-medium text-text tabular-nums">{cop(day.perDay)}</span>
            <p className="text-sm text-text-dim">
              durante {day.days} días, hasta tu ingreso del {shortDay(day.next, today)}. Ya aparté {cop(reserved)} para {home.debt_reserve > 0 ? "pagos y deudas" : "tus pagos"}.
            </p>
            {day.short > 0 && (
              <p className="flex items-center gap-2 text-sm text-red">
                Te faltan {cop(day.short)} para cubrir lo apartado.
              </p>
            )}
            <Button variant="ghost" size="xs" className="-ml-2 self-start" aria-expanded={method} onClick={() => setMethod((v) => !v)}>
              {method ? "Ocultar el cálculo" : "¿Cómo se calcula?"}
            </Button>
            {method && (
              <p className="max-w-prose text-xs leading-relaxed text-text-dim tabular-nums">
                ({cop(home.cash.cop)} en pesos − {cop(reserved)} apartados) ÷ {day.days} días. Si un día gastas menos, los demás suben.
                {home.cash.usd > 0 && <> Tus {money(home.cash.usd, "USD")} no se cuentan: son tu reserva.</>}
              </p>
            )}
          </>
        ) : (
          <p className="max-w-prose text-sm text-text">Falta saber qué día te pagan. Ponlo en tu plan mensual, en Hermes Phone, y aquí sale cuánto puedes gastar.</p>
        )}
      </section>

      <BeforeBuying home={home} onDone={onDone} />

      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-medium text-text">Pagos que siguen</h2>
          {home.bills.length > 0 && <span className="text-xs text-text-faint tabular-nums">{cop(home.bills_total)}</span>}
        </div>
        {home.bills.length > 0 ? (
          <ul className="flex flex-col divide-y divide-line">
            {home.bills.map((b) => <Bill key={b.id} b={b} today={today} wallets={wallets} onDone={onDone} />)}
          </ul>
        ) : (
          <p className="text-sm text-text-dim">No tienes pagos pendientes.</p>
        )}
        <NewBill onDone={onDone} />
      </section>

      {open.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-sm font-medium text-text">Lo que debes</h2>
              <span className="text-2xl leading-tight font-medium text-text tabular-nums">{cop(total)}</span>
              {sim?.end && <span className="text-sm text-text-dim">En cero el {shortDay(sim.end, today)} si abonas {cop(home.monthly!)} al mes.</span>}
            </div>
            <Button size="sm" onClick={onDebts}>Ver el plan</Button>
          </div>
          {paidOff > 0 && <Progress value={paidOff} max={paidOff + total} label="Deuda pagada" />}
        </section>
      )}

      <Unnamed data={home.unnamed} onName={onName} />
    </div>
  );
}
