/**
 * Recuperación de una junta en vivo cuya ingesta falló — la parte PURA.
 *
 * Caso real (2026-11-13): 48 min de junta, se detuvo bien, y el análisis cayó
 * con "You've hit your session limit · resets 1:50pm". El snapshot quedó a
 * salvo en el vault, pero solo se reintentaba al REINICIAR el agente y la web
 * decía "La junta terminó con error en el agente": parecía perdida.
 *
 * Dos reglas (las mismas del runner de tareas programadas):
 * - el límite del plan NO es un fallo del análisis: no hubo trabajo, se
 *   reintenta sin gastar intentos;
 * - un fallo CON trabajo se reintenta pocas veces: repetirlo solo repite el gasto.
 */
import type { LiveMeetingStatus } from "@hermes/shared";

/** Fallos con trabajo que aguanta un snapshot antes de dejar de reintentarse solo. */
export const MAX_RECOVER_FAILURES = 3;

const text = (err: unknown): string => (err instanceof Error ? err.message : String(err ?? ""));

/**
 * El plan de Claude se quedó sin cupo (sesión, 5 horas, semana) o la API está saturada.
 * «5-hour limit» (2026-12-07) trae dígito y guion: con `[a-z ]` se contaba como fallo
 * con trabajo, gastaba los 3 intentos antes del reset y la junta quedaba varada.
 */
export function isPlanLimitError(err: unknown): boolean {
  return /hit your [\w -]*limit|(session|usage|weekly|rate)[ _-]?limit|limit reached|overloaded/i.test(
    text(err),
  );
}

/** "1:50pm" de «…session limit · resets 1:50pm (America/Bogota)»; null si no lo dice. */
export function planResetOf(err: unknown): string | null {
  const m = text(err).match(/resets\s+(?:at\s+)?([^()·|\n]+?)\s*(?:\(|·|\||$)/i);
  return m?.[1]?.trim() || null;
}

/** Lo que lee el dueño cuando el acta no salió: el motivo y que nada se perdió. */
export function liveFailureMessage(err: unknown, kind: "junta" | "clase"): string {
  const what = kind === "clase" ? "el reporte de la clase" : "el acta";
  if (isPlanLimitError(err)) {
    const reset = planResetOf(err);
    return `El plan de Claude llegó a su límite${reset ? ` (vuelve a las ${reset})` : ""}. La transcripción está a salvo: ${what} se genera solo cuando vuelva.`;
  }
  const why = text(err)
    .replace(/^Error:\s*/i, "")
    .slice(0, 160);
  return `No se pudo generar ${what}: ${why}. La transcripción está a salvo y se reintenta sola.`;
}

/**
 * ¿Se intenta recuperar este snapshot en esta pasada? Una sesión VIVA en
 * memoria también tiene su `.live-*.json` (es su seguro anti-reinicio):
 * ingerirlo sacaría un acta de una junta que sigue corriendo.
 */
export function recoverable(opts: { memoryStatus?: LiveMeetingStatus; failures: number }): boolean {
  if (opts.memoryStatus && opts.memoryStatus !== "error") return false;
  return opts.failures < MAX_RECOVER_FAILURES;
}
