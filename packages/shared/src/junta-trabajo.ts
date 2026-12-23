/**
 * De una junta a cambios de OpenSpec: qué puntos del acta se pueden citar y qué
 * propuestas del modelo se aceptan. Sin cita válida no hay cambio. Tests en
 * `apps/agent/src/frentes/junta-trabajo.test.ts`.
 */
import type { CambioAbierto } from "./frentes.js";
import { isOwner, type OwnerNames } from "./meeting-outcomes.js";
import type { Meeting } from "./types.js";

export const MAX_CAMBIOS_POR_JUNTA = 4;

export interface PuntoActa {
  /** D1 decisión · C1 compromiso · A1 accionable · Q1 pregunta. */
  ref: string;
  texto: string;
  /** Es un compromiso de otra persona: no puede originar trabajo del dueño. */
  deOtro: boolean;
}

export function puntosDelActa(m: Pick<Meeting, "outcomes" | "actionables">, owner: OwnerNames): PuntoActa[] {
  const o = m.outcomes;
  return [
    ...(o?.decisions ?? []).map((d, i) => ({ ref: `D${i + 1}`, texto: d.text, deOtro: false })),
    ...(o?.commitments ?? []).map((c, i) => ({ ref: `C${i + 1}`, texto: `${c.who}: ${c.what}${c.when ? ` (${c.when})` : ""}`, deOtro: !isOwner(c.who, owner) })),
    ...m.actionables.map((a, i) => ({ ref: `A${i + 1}`, texto: `${a.title}. ${a.one_liner}`, deOtro: false })),
    ...(o?.questions ?? []).map((q, i) => ({ ref: `Q${i + 1}`, texto: q, deOtro: false })),
  ];
}

export interface CambioPropuesto {
  tipo: "nueva" | "amplia";
  repo: string;
  /** Carpeta en openspec/changes. */
  cambio: string;
  titulo: string;
  /** Qué hay que lograr, en una o dos frases. */
  que: string;
  citas: string[];
}

export function slugCambio(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/, "");
}

/**
 * Lo que el modelo propuso, filtrado: repo conocido, al menos una cita del acta
 * que le toque al dueño, y nueva/amplía según lo que de verdad existe.
 */
export function validarCambios(
  raw: readonly Partial<CambioPropuesto>[],
  ctx: { puntos: PuntoActa[]; repos: string[]; abiertos: Pick<CambioAbierto, "repo" | "cambio">[] },
): CambioPropuesto[] {
  const citables = new Set(ctx.puntos.filter((p) => !p.deOtro && !p.ref.startsWith("Q")).map((p) => p.ref));
  const out = new Map<string, CambioPropuesto>();
  for (const r of raw) {
    const repo = ctx.repos.find((x) => x.toLowerCase() === String(r.repo ?? "").trim().toLowerCase());
    const citas = [...new Set((r.citas ?? []).map((c) => String(c).trim().toUpperCase()))].filter((c) => citables.has(c));
    const titulo = String(r.titulo ?? "").trim().slice(0, 120);
    if (!repo || !citas.length || !titulo) continue;
    const pedido = String(r.cambio ?? "").trim();
    const abierto = ctx.abiertos.find((a) => a.repo === repo && a.cambio.toLowerCase() === pedido.toLowerCase());
    const cambio = abierto?.cambio ?? (slugCambio(pedido) || slugCambio(titulo));
    if (!cambio) continue;
    const key = `${repo}/${cambio}`;
    const prev = out.get(key);
    if (prev) {
      prev.citas = [...new Set([...prev.citas, ...citas])];
      continue;
    }
    if (out.size >= MAX_CAMBIOS_POR_JUNTA) continue;
    out.set(key, { tipo: abierto ? "amplia" : "nueva", repo, cambio, titulo, que: String(r.que ?? "").trim().slice(0, 600), citas });
  }
  return [...out.values()];
}
