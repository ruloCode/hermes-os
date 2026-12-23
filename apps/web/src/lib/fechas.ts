// Fechas en palabras para la interfaz por agentes.

const DAY = 86_400_000;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const daysAgo = (d: Date) => Math.round((midnight(new Date()) - midnight(d)) / DAY);

export const hora = (iso: string) => new Date(iso).toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" });

/** "Hoy", "Ayer", "Lunes 21 de diciembre". */
export function dia(iso: string): string {
  const d = new Date(iso);
  const n = daysAgo(d);
  if (n === 0) return "Hoy";
  if (n === 1) return "Ayer";
  const s = d.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
  return (s.charAt(0).toUpperCase() + s.slice(1)).replace(",", "");
}

/** Para una lista angosta: la hora si es de hoy, "Ayer", el día o la fecha corta. */
export function corta(iso: string): string {
  const d = new Date(iso);
  const n = daysAgo(d);
  if (n <= 0) return hora(iso);
  if (n === 1) return "Ayer";
  if (n < 7) return d.toLocaleDateString("es-CO", { weekday: "short" }).replace(".", "");
  return d.toLocaleDateString("es-CO", { day: "numeric", month: "short" }).replace(".", "").replace(" de ", " ");
}

export function hace(iso: string): string {
  const s = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return "hace un momento";
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86400);
  return `hace ${d} ${d === 1 ? "día" : "días"}`;
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const reloj = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
