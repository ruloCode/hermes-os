/**
 * Lo que el agente de finanzas (`finanzas: true` en frentes.json) tiene de más
 * que los otros: el estado de la plata en cada turno y una herramienta para
 * corregir el libro, las deudas y los pagos. Leer gastos, saldos y si una compra
 * cabe ya lo dan las tools de Hermes. Mueve registros, nunca plata.
 */
import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { moneyText } from "@hermes/shared";
import { z } from "zod";
import { addPending, addWish, closeWish, debtPlanText, financeHome, pay, removePending, saveDebt, setPace } from "./debts.js";
import { listTransactions, updateTransaction, voidTransaction } from "./store.js";
import { balancesToText } from "./wallets.js";

export const FINANZAS_TOOL = "mcp__finanzas__libro";

const cop = (n: number) => moneyText(n, "COP");

/** Los ids viven aquí: sin ellos no se puede marcar ni corregir nada. */
export async function estadoFinanzas(): Promise<string> {
  const h = await financeHome();
  return [
    "Pagos pendientes:",
    ...(h.bills.length ? h.bills.map((b) => `- [${b.id}] ${b.label}: ${cop(b.amount)}${b.due ? `, vence ${b.due}` : ", sin fecha"}`) : ["- ninguno"]),
    "Deudas:",
    ...h.debts.map((d) => `- [${d.id}] ${d.name}: ${cop(d.balance)}${d.min ? `, mínimo ${cop(d.min)}` : ""}${d.rate == null ? ", tasa sin confirmar" : `, ${d.rate} % E.A.`} (dato del ${d.as_of})`),
    ...(h.wishes.length ? ["Compras en espera de 24 horas:", ...h.wishes.map((w) => `- [${w.id}] ${w.label}: ${cop(w.amount)}, se decide desde ${w.until}`)] : []),
  ].join("\n");
}

/** El estado de ahora, en cada turno: las cifras de una conversación vieja engañan. */
export async function notaFinanzas(): Promise<string> {
  try {
    const [saldos, plan, estado] = await Promise.all([balancesToText(), debtPlanText(), estadoFinanzas()]);
    return `[Estado de su plata AHORA, del libro. Manda sobre cualquier cifra anterior de la conversación o de tus notas. Usa estas cifras tal cual; si algo no está, dilo o pregúntalo, no lo supongas.\n${saldos ?? "Sin saldos registrados."}\n${plan}\n${estado}\nPara cambiar algo del libro usa ${FINANZAS_TOOL}. Los pagos van ahí, no en la lista de pendientes.]`;
  } catch (err) {
    console.error("[finance] nota del agente:", err);
    return "[No se pudo leer el libro de finanzas en este turno: dilo y no des cifras.]";
  }
}

const ACCIONES = ["ver", "movimientos", "pagar", "agregar_pago", "quitar_pago", "deuda", "abono_mensual", "corregir", "anular", "esperar_compra", "cerrar_compra"] as const;

type Entrada = {
  accion: (typeof ACCIONES)[number];
  id?: string;
  nombre?: string;
  monto?: number;
  cuenta?: string;
  fecha?: string;
  categoria?: string;
  tasa?: number;
  minimo?: number;
  vencida?: boolean;
  no_abonar?: boolean;
  sigue?: string;
  acuerdo?: number;
  mes?: string;
  compro?: boolean;
};

export async function usarLibro(e: Entrada): Promise<string> {
  const falta = (que: string) => `Falta ${que}. No cambié nada.`;
  switch (e.accion) {
    case "ver":
      return estadoFinanzas();
    case "movimientos": {
      const l = await listTransactions({ month: e.mes, category: e.categoria, limit: 80 });
      return l.map((t) => `[${t.id}] ${t.occurred_on} ${t.kind === "income" ? "+" : "-"}${moneyText(t.amount, t.currency)} ${t.category}, ${t.account ?? "sin cuenta"}: ${t.note ?? ""}`).join("\n") || "No hay movimientos con ese filtro.";
    }
    case "pagar": {
      if (!e.id) return falta("el id del pago o de la deuda");
      const h = await financeHome();
      const deuda = h.debts.some((d) => d.id === e.id);
      const r = await pay(deuda ? "debt" : "bill", e.id, { amount: e.monto, account: e.cuenta });
      if (!r.ok) return "No encontré el movimiento en el libro. Pregúntale desde qué cuenta pagó y vuelve a llamar con `cuenta`.";
      return `${r.found ? "Marcado como pagado; el movimiento ya estaba en el libro" : "Marcado como pagado y anotado el gasto"}: ${cop(r.amount)}.`;
    }
    case "agregar_pago": {
      const b = await addPending({ label: e.nombre, amount: e.monto, due: e.fecha, category: e.categoria, debt_id: e.id });
      return `Agregado: [${b.id}] ${b.label}, ${cop(b.amount)}${b.due ? `, vence ${b.due}` : ""}.`;
    }
    case "quitar_pago":
      return e.id ? ((await removePending(e.id)) ? "Quitado de la lista." : "Ese pago no existe.") : falta("el id del pago");
    case "deuda": {
      const d = await saveDebt(e.id ?? null, {
        ...(e.nombre !== undefined ? { name: e.nombre } : {}),
        ...(e.monto !== undefined ? { balance: e.monto } : {}),
        ...(e.tasa !== undefined ? { rate: e.tasa } : {}),
        ...(e.minimo !== undefined ? { min: e.minimo } : {}),
        ...(e.vencida !== undefined ? { overdue: e.vencida } : {}),
        ...(e.no_abonar !== undefined ? { hold: e.no_abonar } : {}),
        ...(e.sigue !== undefined ? { next: e.sigue } : {}),
        ...(e.acuerdo !== undefined ? { settle: { total: e.acuerdo, due: e.fecha } } : {}),
      });
      return `Guardada: [${d.id}] ${d.name}, ${cop(d.balance)}.`;
    }
    case "abono_mensual":
      if (!e.monto) return falta("el monto");
      await setPace(e.monto, e.fecha);
      return `Abono mensual a deudas: ${cop(e.monto)}${e.fecha ? ` desde ${e.fecha}` : ""}.`;
    case "corregir": {
      const n = Number(e.id);
      if (!Number.isInteger(n)) return falta("el id del movimiento");
      const patch = { ...(e.categoria !== undefined ? { category: e.categoria } : {}), ...(e.nombre !== undefined ? { note: e.nombre } : {}), ...(e.monto !== undefined ? { amount: e.monto } : {}), ...(e.cuenta !== undefined ? { account: e.cuenta } : {}) };
      if (!Object.keys(patch).length) return falta("qué corregir");
      if (e.monto !== undefined && !(e.monto > 0)) return "El monto no sirve. No cambié nada.";
      const t = await updateTransaction(n, patch);
      return t ? `Corregido: ${t.occurred_on}, ${moneyText(t.amount, t.currency)}, ${t.category}, ${t.note ?? "sin nota"}.` : "Ese movimiento no existe.";
    }
    case "anular": {
      const n = Number(e.id);
      if (!Number.isInteger(n)) return falta("el id del movimiento");
      return (await voidTransaction(n)) ? "Anulado: ya no cuenta y el saldo volvió a como estaba." : "Ese movimiento no existe.";
    }
    case "esperar_compra": {
      const w = await addWish({ label: e.nombre, amount: e.monto });
      return `En espera 24 horas: [${w.id}] ${w.label}, ${cop(w.amount)}.`;
    }
    case "cerrar_compra":
      if (!e.id || e.compro === undefined) return falta("el id y si la compró");
      await closeWish(e.id, e.compro ? "bought" : "dropped");
      return e.compro ? "Anotado: la compró." : `Anotado: no la compró.`;
  }
}

export function finanzasMcp() {
  return createSdkMcpServer({
    name: "finanzas",
    version: "1.0.0",
    tools: [
      tool(
        "libro",
        "Consulta y corrige el libro de finanzas del dueño. No mueve plata: solo registra lo que él ya hizo o decidió. " +
          "ver: pagos, deudas y compras en espera, con sus ids. movimientos: los del mes (`mes` AAAA-MM, `categoria`). pagar: marca un pago o un abono (`id`; `monto` si es abono a deuda; `cuenta` si no aparece el movimiento). " +
          "agregar_pago: `nombre`, `monto`, `fecha`; `id` = la deuda de la que es cuota. quitar_pago: `id`. deuda: crea una o cambia la del `id` (`monto` = saldo; `acuerdo` = total negociado por escrito, `fecha` = hasta cuándo). abono_mensual: `monto` y `fecha` desde. " +
          "corregir y anular: un movimiento por `id` (`nombre` = nota). esperar_compra: `nombre` y `monto`. cerrar_compra: `id` y `compro`. Quitar, anular o cambiar un monto: solo si él lo pidió.",
        {
          accion: z.enum(ACCIONES),
          id: z.string().optional(),
          nombre: z.string().optional(),
          monto: z.number().positive().optional().describe("En pesos, sin separadores"),
          cuenta: z.string().optional(),
          fecha: z.string().optional().describe("AAAA-MM-DD"),
          categoria: z.string().optional(),
          tasa: z.number().optional().describe("Efectiva anual, en %"),
          minimo: z.number().optional(),
          vencida: z.boolean().optional(),
          no_abonar: z.boolean().optional(),
          sigue: z.string().optional().describe("El siguiente paso con esa deuda"),
          acuerdo: z.number().positive().optional(),
          mes: z.string().optional().describe("AAAA-MM"),
          compro: z.boolean().optional(),
        },
        async (e) => {
          try {
            return { content: [{ type: "text" as const, text: await usarLibro(e) }] };
          } catch (err) {
            return { content: [{ type: "text" as const, text: `No se guardó: ${err instanceof Error ? err.message : String(err)}` }] };
          }
        },
      ),
    ],
  });
}
