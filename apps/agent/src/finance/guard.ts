/**
 * Candado de finanzas para lo que llega del TELÉFONO. Tener el teléfono
 * desbloqueado no basta para ver la plata: la app pide la huella para abrir
 * Finanzas y, mientras está abierta, manda `X-Hermes-Finance: unlocked`.
 * Sin esa marca, a un turno que viene del teléfono se le APAGAN las tools de
 * finanzas en el SDK (disallowedTools) — no es una instrucción al modelo que
 * se pueda convencer, es que la tool no existe en ese turno.
 *
 * Desde la Mac (dashboard, voz del escritorio, tareas programadas) no cambia nada.
 */

export const FINANCE_TOOLS = [
  "log_transaction",
  "list_transactions",
  "get_finance_summary",
  "get_balance",
  "set_wallet_balance",
  "set_budget",
  // v6: disponible de hoy, cargos repetidos, hormiga y desvíos (finance/today-tools.ts).
  "get_finance_today",
].map((t) => `mcp__hermes__${t}`);

/** Sin decirlo, «abre X» o «lee la pantalla» se resolvía en la Mac. Va en el turno, no en lo guardado. */
const NOTA_TELEFONO =
  '[Escribo desde mi teléfono (Hermes Phone). "Abre", "toca", "escribe", "lee la pantalla" son en el TELÉFONO con las tools phone_*, salvo que diga "en la Mac" / "en el computador" / "en el PC": eso es mac_open y mac_media.]';

/** Qué cambia en un turno según de dónde se envió. */
export function turnoDesde(desde: "telefono" | "telefono-finanzas" | undefined): { client: "web" | "phone"; disallowedTools: string[]; nota: string | null } {
  if (!desde) return { client: "web", disallowedTools: [], nota: null };
  const gate = financeGate((h) => (h === "X-Hermes-Client" ? "phone" : h === "X-Hermes-Finance" && desde === "telefono-finanzas" ? "unlocked" : undefined));
  return { client: "phone", disallowedTools: gate.disallowedTools, nota: [NOTA_TELEFONO, gate.note].filter(Boolean).join("\n") };
}

/** El origen de un pedido, para guardarlo con el mensaje: la cola puede correrlo cuando el teléfono ya no está. */
export function origenDe(header: (name: string) => string | undefined): "telefono" | "telefono-finanzas" | undefined {
  if (header("X-Hermes-Client") !== "phone") return undefined;
  return financeGate(header).locked ? "telefono" : "telefono-finanzas";
}

export interface FinanceGate {
  locked: boolean;
  disallowedTools: string[];
  /** Línea para el turno: el modelo sabe POR QUÉ no tiene las tools y qué decir. */
  note: string | null;
}

export function financeGate(header: (name: string) => string | undefined): FinanceGate {
  const fromPhone = header("X-Hermes-Client") === "phone";
  const unlocked = header("X-Hermes-Finance") === "unlocked";
  if (!fromPhone || unlocked) return { locked: false, disallowedTools: [], note: null };
  return {
    locked: true,
    disallowedTools: FINANCE_TOOLS,
    note: "[Finanzas está BLOQUEADA en el teléfono: no tienes tools de plata en este turno. Si pregunta por saldos, gastos o movimientos, no los adivines ni los saques de memorias: dile que abra Tú → Finanzas y confirme con su huella, y que luego te pregunte.]",
  };
}
