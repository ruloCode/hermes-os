/**
 * Candado de finanzas para lo que llega del TELÉFONO. Tener el teléfono
 * desbloqueado no basta para ver la plata: la app pide la huella para abrir
 * Finanzas y, mientras está abierta, manda `X-Hermes-Finance: unlocked`.
 * Sin esa marca, a un turno que viene del teléfono se le APAGAN las tools de
 * finanzas en el SDK (disallowedTools) — no es una instrucción al modelo que
 * se pueda convencer, es que la tool no existe en ese turno.
 *
 * Desde la Mac (chat, voz, tareas) pasa lo mismo mientras el candado de Finanzas
 * esté cerrado (`finanzasCerradas`, frentes/candado.ts). Sin candado, y en las
 * tareas programadas, no cambia nada.
 */
import { homedir } from "node:os";
import { join } from "node:path";
import type { MensajeEnCola } from "@hermes/shared";
import { carpetaPrivada } from "../frentes/privado.js";
import { loadFrentes } from "../frentes/store.js";

export const FINANCE_TOOLS = [
  "log_transaction",
  "list_transactions",
  "get_finance_summary",
  "get_balance",
  "set_wallet_balance",
  "set_budget",
  // v6: disponible de hoy, cargos repetidos, hormiga y desvíos (finance/today-tools.ts).
  "get_finance_today",
  "get_debt_plan",
  "check_purchase",
].map((t) => `mcp__hermes__${t}`).concat("mcp__finanzas__libro");

/** Con las tools apagadas, el modelo iba derecho a leer los archivos del libro. Salud y los demás conservan sus carpetas. */
const carpetas = () => [join(process.env.HERMES_HOME || join(homedir(), ".hermes-os"), "finance"), ...loadFrentes().filter((f) => f.candado).map((f) => carpetaPrivada(f.id))];
const negadas = () => [...FINANCE_TOOLS, ...carpetas().flatMap((d) => ["Read", "Glob", "Grep", "Edit", "Write"].map((t) => `${t}(/${d}/**)`))];

/** ¿Una orden de terminal va a esos archivos? Es un freno, no una muralla: quien manda en la Mac los puede leer. */
export function tocaFinanzas(orden: string): boolean {
  return /\.hermes-os\/?(?:finance|\*|privado\/?(?:\*|$|["'\s;|&])|$|["'\s;|&])/i.test(orden) || carpetas().some((d) => orden.includes(d) || orden.includes(d.replace(homedir(), "").slice(1)));
}

type Desde = MensajeEnCola["desde"];

/** Sin decirlo, «abre X» o «lee la pantalla» se resolvía en la Mac. Va en el turno, no en lo guardado. */
const NOTA_TELEFONO =
  '[Escribo desde mi teléfono (Hermes Phone). "Abre", "toca", "escribe", "lee la pantalla" son en el TELÉFONO con las tools phone_*, salvo que diga "en la Mac" / "en el computador" / "en el PC": eso es mac_open y mac_media.]';

const NOTA_MAC =
  "[Finanzas está BLOQUEADA en la Mac: no tienes tools de plata en este turno. Si pregunta por saldos, gastos, deudas o movimientos, no des cifras: ni de memorias, ni de lo ya hablado, ni de archivos. Dile que abra Finanzas, escriba su clave y te pregunte otra vez.]";

/** Qué cambia en un turno según de dónde se envió. */
export function turnoDesde(desde: Desde): { client: "web" | "phone"; disallowedTools: string[]; nota: string | null } {
  if (!desde) return { client: "web", disallowedTools: [], nota: null };
  if (desde === "mac-cerrada") return { client: "web", disallowedTools: negadas(), nota: NOTA_MAC };
  const gate = financeGate((h) => (h === "X-Hermes-Client" ? "phone" : h === "X-Hermes-Finance" && desde === "telefono-finanzas" ? "unlocked" : undefined));
  return { client: "phone", disallowedTools: gate.disallowedTools, nota: [NOTA_TELEFONO, gate.note].filter(Boolean).join("\n") };
}

/** El origen de un pedido, para guardarlo con el mensaje: la cola puede correrlo cuando el teléfono ya no está. */
export function origenDe(header: (name: string) => string | undefined, cerradas = false): Desde {
  if (header("X-Hermes-Client") !== "phone") return cerradas ? "mac-cerrada" : undefined;
  return cerradas || financeGate(header).locked ? "telefono" : "telefono-finanzas";
}

export interface FinanceGate {
  locked: boolean;
  disallowedTools: string[];
  /** Línea para el turno: el modelo sabe POR QUÉ no tiene las tools y qué decir. */
  note: string | null;
}

export function financeGate(header: (name: string) => string | undefined, cerradas = false): FinanceGate {
  const fromPhone = header("X-Hermes-Client") === "phone";
  const unlocked = header("X-Hermes-Finance") === "unlocked";
  if (cerradas && !fromPhone) return { locked: true, disallowedTools: negadas(), note: NOTA_MAC };
  if (!cerradas && (!fromPhone || unlocked)) return { locked: false, disallowedTools: [], note: null };
  return {
    locked: true,
    disallowedTools: negadas(),
    note: "[Finanzas está BLOQUEADA en el teléfono: no tienes tools de plata en este turno. Si pregunta por saldos, gastos o movimientos, no los adivines ni los saques de memorias: dile que abra Tú → Finanzas y confirme con su huella, y que luego te pregunte.]",
  };
}
