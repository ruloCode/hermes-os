/**
 * Salir de deudas: en qué orden se pagan, cuándo se acaba y cuánto se puede
 * gastar al día hasta el próximo ingreso. Puro: la web simula en vivo con esto
 * y el agente responde con lo mismo.
 *
 * Orden: acuerdo firmado (tiene fecha y se pierde) → vencidas (reporte y
 * cobranza) → la tasa más alta. Se paga el mínimo de todas y el resto va a UNA.
 * Una tasa que el dueño no ha dicho se asume en el tope legal (`cap`): el plan
 * puede salir mejor de lo dicho, no peor.
 */
export interface Debt {
  id: string;
  name: string;
  balance: number;
  /** Efectiva anual en %. null = no se sabe. */
  rate: number | null;
  /** Pago mínimo mensual. */
  min: number | null;
  overdue: boolean;
  /** Acuerdo por escrito: con `total` queda en paz y salvo si se paga antes de `due`. */
  settle: { total: number; due: string | null } | null;
  /** Vencida con posible descuento: no abonar hasta tener acuerdo. */
  hold: boolean;
  /** Lo siguiente que hay que hacer con ella. */
  next: string | null;
}

export interface PayoffStep {
  date: string;
  paid: { id: string; amount: number }[];
  /** Deudas que quedan en cero en este pago. */
  closed: string[];
  left: number;
}

export interface Payoff {
  steps: PayoffStep[];
  /** null = con ese abono no se acaba nunca (o en más de 10 años). */
  end: string | null;
  interest: number;
}

export const owed = (d: Debt): number => (d.settle ? d.settle.total : d.balance);

export function payoffOrder(debts: readonly Debt[], cap: number): Debt[] {
  const group = (d: Debt) => (d.settle ? 0 : d.overdue ? 1 : 2);
  return debts
    .filter((d) => owed(d) > 0)
    .sort((a, b) => group(a) - group(b) || (b.rate ?? cap) - (a.rate ?? cap) || owed(a) - owed(b));
}

/** "2027-01-30" + 1 mes → "2027-02-28"; conserva el día original para los meses siguientes. */
export function addMonths(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0));
  last.setUTCDate(Math.min(d, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}

const MAX_MONTHS = 120;

export function simulatePayoff(debts: readonly Debt[], monthly: number, first: string, cap: number): Payoff {
  const live = payoffOrder(debts, cap).map((d) => ({ d, left: owed(d), r: d.settle ? 0 : (1 + (d.rate ?? cap) / 100) ** (1 / 12) - 1 }));
  const steps: PayoffStep[] = [];
  let interest = 0;
  for (let i = 0; i < MAX_MONTHS && live.some((x) => x.left > 0); i++) {
    for (const x of live) {
      const add = x.left * x.r;
      x.left += add;
      interest += add;
    }
    let money = monthly;
    const paid = new Map<string, number>();
    const pay = (x: (typeof live)[number], amount: number) => {
      const p = Math.min(amount, x.left, money);
      if (p <= 0) return;
      x.left = x.left - p < 1 ? 0 : x.left - p;
      money -= p;
      paid.set(x.d.id, (paid.get(x.d.id) ?? 0) + p);
    };
    const open = live.filter((x) => x.left > 0);
    for (const x of open) if (x.d.min) pay(x, x.d.min);
    for (const x of open) pay(x, x.left);
    steps.push({
      date: addMonths(first, i),
      paid: [...paid].map(([id, amount]) => ({ id, amount: Math.round(amount) })),
      closed: open.filter((x) => x.left === 0).map((x) => x.d.id),
      left: Math.round(live.reduce((s, x) => s + x.left, 0)),
    });
  }
  const done = live.every((x) => x.left === 0);
  return { steps, end: done ? (steps.at(-1)?.date ?? null) : null, interest: Math.round(interest) };
}

const DAY = 86_400_000;
const at = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** Fechas de ingreso alrededor de hoy, según los días fijos del plan. */
export function paydays(items: readonly { kind: string; day?: number | null }[], today: string): { prev: string; next: string } | null {
  const days = items.filter((i) => i.kind === "income" && i.day).map((i) => i.day!);
  if (!days.length) return null;
  const month = `${today.slice(0, 7)}-01`;
  const dates = [-1, 0, 1]
    .flatMap((n) => days.map((d) => {
      const first = addMonths(month, n);
      const last = Number(new Date(at(addMonths(first, 1)) - DAY).toISOString().slice(8, 10));
      return `${first.slice(0, 8)}${String(Math.min(d, last)).padStart(2, "0")}`;
    }))
    .sort();
  return { prev: dates.filter((d) => d <= today).at(-1)!, next: dates.find((d) => d > today)! };
}

/** Lo que hay, menos lo apartado, repartido entre los días que faltan para el ingreso. */
export function perDay(cash: number, reserved: number, today: string, next: string): { perDay: number; days: number; short: number } {
  const days = Math.max(1, Math.round((at(next) - at(today)) / DAY));
  const free = cash - reserved;
  return { perDay: Math.max(0, Math.floor(free / days)), days, short: Math.max(0, Math.ceil(-free)) };
}

// ── Antes de gastar ────────────────────────────────────────────────────

export interface PurchaseCheck {
  verdict: "cabe" | "espera" | "no";
  /** Lo que quedaría para gastar al día. */
  perDayAfter: number;
  /** Cuántos días de gasto se lleva. */
  daysUsed: number;
}

/**
 * ¿Cabe esta compra? `free` = lo que hay menos lo apartado. Cabe si no pasa de
 * lo de un día; si toca la plata de pagos ya apartados es que no; en medio, se
 * deja enfriar un día antes de decidir.
 */
export function checkPurchase(amount: number, free: number, days: number): PurchaseCheck {
  const perDayNow = Math.max(0, free / days);
  return {
    verdict: amount <= perDayNow ? "cabe" : amount > free ? "no" : "espera",
    perDayAfter: Math.max(0, Math.floor((free - amount) / days)),
    daysUsed: perDayNow > 0 ? Math.round((amount / perDayNow) * 10) / 10 : 0,
  };
}
