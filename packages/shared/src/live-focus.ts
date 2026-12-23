/**
 * Junta en vivo, UNA ayuda a la vez: cuál se destaca y cuándo cambia. Las
 * demás quedan en el historial. Tests en `apps/agent/src/meetings/live-focus.test.ts`.
 */
import type { LiveSuggestionKind } from "./types.js";

export interface LiveHelpItem {
  id: string;
  kind: LiveSuggestionKind;
  atMs: number;
  manual?: boolean;
}

/** Lo que se alcanza a leer antes de cambiar por otra de igual o menor prioridad. */
export const HELP_HOLD_MS = 60_000;
/** Una ayuda más vieja que esto ya no responde a lo que se está hablando. */
export const HELP_FRESH_MS = 90_000;

export function helpPriority(h: LiveHelpItem): number {
  if (h.manual) return 5; // la pediste tú
  if (h.kind === "decir") return 4; // te preguntaron a ti
  if (h.kind === "aportar" || h.kind === "preguntar") return 3;
  if (h.kind === "pulir") return 2;
  return 1;
}

const best = (list: LiveHelpItem[]) =>
  [...list].sort((a, b) => helpPriority(b) - helpPriority(a) || b.atMs - a.atMs)[0] ?? null;

/**
 * La ayuda destacada. La actual se queda hasta que se use, llegue una más
 * importante o pase el tiempo de lectura con otra esperando.
 */
export function pickLiveHelp(
  items: LiveHelpItem[],
  state: { current: string | null; shownMs: number; gone: ReadonlySet<string> },
  nowMs: number,
): string | null {
  const open = items.filter((i) => !state.gone.has(i.id));
  const current = open.find((i) => i.id === state.current);
  const fresh = open.filter((i) => nowMs - i.atMs <= HELP_FRESH_MS);
  if (!current) return best(fresh)?.id ?? null;
  // Solo compite lo que llegó DESPUÉS: lo que ya se vio no vuelve solo.
  const next = best(fresh.filter((i) => i.id !== current.id && i.atMs >= current.atMs));
  if (!next) return current.id;
  if (helpPriority(next) > helpPriority(current) || state.shownMs >= HELP_HOLD_MS) return next.id;
  return current.id;
}
