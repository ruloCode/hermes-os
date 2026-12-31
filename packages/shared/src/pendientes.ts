/**
 * Lo pendiente de un agente, siempre a la vista: citas, papeles, llamadas.
 * Puro: el orden, lo que ya aprieta y cómo se dice la fecha.
 *
 * Tests en `apps/agent/src/frentes/pendientes.test.ts`.
 */
export interface Pendiente {
  id: string;
  texto: string;
  /** «AAAA-MM-DD», hora local del dueño. */
  fecha?: string;
  /** «HH:MM», solo con fecha. */
  hora?: string;
  nota?: string;
  creado: string;
  /** Cuándo se marcó hecho (ISO). */
  hecho?: string;
}

export interface CambioPendiente {
  texto?: unknown;
  fecha?: unknown;
  hora?: unknown;
  nota?: unknown;
  hecho?: unknown;
}

const DIA = 86_400_000;
const dia = (f: string) => Date.parse(`${f}T00:00:00Z`);

/** Una fecha que existe en el calendario: el 31 de febrero no pasa. */
export const fechaValida = (f: unknown): f is string =>
  typeof f === "string" && /^\d{4}-\d{2}-\d{2}$/.test(f) && Number.isFinite(dia(f)) && new Date(dia(f)).toISOString().slice(0, 10) === f;
export const horaValida = (h: unknown): h is string => typeof h === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(h);

/** Días que faltan (negativo = vencido); null sin fecha. */
export const faltan = (p: Pendiente, hoy: string): number | null => (p.fecha ? Math.round((dia(p.fecha) - dia(hoy)) / DIA) : null);

/** Vencido, de hoy o de mañana. */
export function aprieta(p: Pendiente, hoy: string): boolean {
  const n = faltan(p, hoy);
  return !p.hecho && n !== null && n <= 1;
}

/** Los abiertos: primero por fecha y hora, al final los que no tienen. */
export function abiertos(lista: readonly Pendiente[]): Pendiente[] {
  const clave = (p: Pendiente) => `${p.fecha ?? "9999-99-99"} ${p.hora ?? "99:99"} ${p.creado}`;
  return lista.filter((p) => !p.hecho).sort((a, b) => (clave(a) < clave(b) ? -1 : 1));
}

/** «Hoy, 3:00 p. m.», «Mañana», «Venció hace 3 días», «lunes 5 de enero». */
export function cuandoToca(p: Pendiente, hoy: string): string {
  const n = faltan(p, hoy);
  if (n === null) return "Sin fecha";
  if (n < 0) return n === -1 ? "Venció ayer" : `Venció hace ${-n} días`;
  let s = "Hoy";
  if (n === 1) s = "Mañana";
  else if (n > 1) {
    s = new Intl.DateTimeFormat("es-CO", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(dia(p.fecha!))).replace(",", "");
  }
  if (!p.hora) return s;
  const [h, m] = p.hora.split(":").map(Number) as [number, number];
  return `${s}, ${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "a. m." : "p. m."}`;
}
