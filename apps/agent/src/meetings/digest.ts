/**
 * Lo que dejaron las juntas de un día: el puente entre "grabé tres juntas" y
 * "qué hago ahora". Junta las actas del rango (de un proyecto o de todos) y
 * arma una sola lectura con `buildDigest` (puro, en shared). Sin modelo: todo
 * sale de lo que cada acta ya tiene guardado, así que es instantáneo y no
 * inventa. Quien quiera un plan lo arma el chat de Hermes ENCIMA de esto
 * (tool `meetings_digest`).
 */
import {
  buildDigest,
  dayKeyOf,
  digestMarkdown,
  type MeetingDigestResponse,
} from "@hermes/shared";
import { env } from "../env.js";
import { ownerFor } from "../frentes/store.js";
import { OWNER } from "../owner.js";
import { readProjects } from "../vault/projects.js";
import { meetingsInRange } from "./store.js";

const TZ = env.SCHEDULED_TZ;

/** Medianoche de pared de `day` (AAAA-MM-DD) en la zona del dueño, como instante. */
export function dayStart(day: string, timeZone: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) throw new Error(`día inválido: ${day} (usa AAAA-MM-DD)`);
  // Se busca el instante cuya fecha de pared es `day 00:00`: se parte de UTC y
  // se corrige con el desfase que tiene ESA zona ese día (sirve con o sin horario de verano).
  const guess = Date.UTC(y, m - 1, d, 0, 0, 0);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(guess));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asWall = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return new Date(guess - (asWall - guess));
}

export type DigestResult = MeetingDigestResponse;

export async function meetingsDigest(opts: {
  project?: string;
  /** Último día del rango; por defecto hoy. */
  day?: string;
  /** Cuántos días hacia atrás incluye (1 = solo `day`). */
  days?: number;
  /** Incluir el resumen de cada junta en el markdown. */
  summaries?: boolean;
}): Promise<DigestResult> {
  const to = opts.day?.trim() || dayKeyOf(new Date(), TZ);
  const days = Math.min(31, Math.max(1, Math.round(opts.days ?? 1)));
  const end = new Date(dayStart(to, TZ).getTime() + 86_400_000 + 3_600_000); // +1 h: cubre un cambio de hora
  const endDay = dayStart(dayKeyOf(end, TZ), TZ); // medianoche del día siguiente
  const start = new Date(dayStart(to, TZ).getTime() - (days - 1) * 86_400_000);
  const from = dayKeyOf(start, TZ);

  const project = opts.project?.trim() || undefined;
  const info = project
    ? (await readProjects()).find((p) => p.slug.toLowerCase() === project.toLowerCase())
    : undefined;
  const meetings = await meetingsInRange(start, endDay, project);
  const digest = buildDigest(
    meetings.map((m) => ({
      id: m.id,
      project_slug: m.project_slug,
      title: m.title,
      fecha: m.fecha,
      duracion_min: m.duracion_min ?? null,
      summary: m.summary,
      outcomes: m.outcomes,
      actionables: m.actionables.map((a) => ({
        idx: a.idx,
        title: a.title,
        one_liner: a.one_liner,
        status: a.status ?? null,
        linear_identifier: a.linear_identifier ?? null,
      })),
    })),
    project ? ownerFor(project) : { name: OWNER, aliases: env.OWNER_ALIASES },
  );
  const range = from === to ? to : `${from} a ${to}`;
  const title = `Juntas · ${info?.name ?? project ?? "todos los proyectos"} · ${range}`;
  return {
    ...digest,
    project: info?.slug ?? project ?? null,
    project_name: info?.name ?? null,
    from,
    to,
    markdown: digestMarkdown(digest, { title, timeZone: TZ, summaries: opts.summaries ?? true }),
  };
}
