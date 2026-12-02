/**
 * Storage de reuniones. Fuente de verdad: markdown en el vault
 * (projects/<slug>/reuniones/<id>.md). Espejo best-effort en Supabase
 * (meetings + meeting_actionables) para búsqueda semántica e historial/estado
 * accesible desde otra Mac. Reusa el parser del vault y el patrón idempotente
 * (local_key sha1) del historial de conversaciones.
 */
import { readFile, readdir, writeFile, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import matter from "gray-matter";
import type {
  LiveClientKind,
  LiveSuggestion,
  Meeting,
  MeetingActionable,
  MeetingCoach,
  MeetingOutcomes,
  MeetingSource,
  MeetingSummary,
} from "@hermes/shared";
import {
  MAX_ACTIONABLES,
  normalizeOutcomes,
  outcomesFrontmatter,
  outcomesMarkdown,
} from "@hermes/shared";
import { env } from "../env.js";
import { supabase } from "../supabase.js";
import { embed } from "../embeddings.js";
import { safeName } from "../conversations.js";
import { extractSection, readProjects } from "../vault/projects.js";
import { tasksForMeeting } from "../tasks/store.js";

/** Fragmento estructurado que produce el pipeline de ingest para persistir. */
export interface MeetingDraft {
  projectSlug: string;
  title: string;
  fecha: Date;
  summary: string;
  transcript: string;
  actionables: { title: string; one_liner: string; exec_prompt: string }[];
  source: MeetingSource;
  sttProvider?: string | null;
  durationSec?: number | null;
  participants?: string[];
  /** sugerencias del copiloto (solo juntas EN VIVO): sección propia en el .md. */
  liveSuggestions?: LiveSuggestion[];
  /** coach de la junta EN VIVO (métricas reales + evaluación si hubo selfSpeaker). */
  coach?: MeetingCoach;
  /** Reunión de equipo: "## Repaso" en markdown (ventanas para aportar + para estudiar). */
  review?: string;
  /** Desde dónde se grabó (dashboard o Hermes Phone) → frontmatter `client`. */
  client?: LiveClientKind;
  /** Decisiones, compromisos, preguntas y riesgos que dejó la junta. */
  outcomes?: MeetingOutcomes;
  /** La grabación llegó sin proyecto y Hermes lo eligió (con su porqué). */
  projectInferred?: { reason: string };
  /** El análisis no vio la transcripción entera (junta muy larga): se dice en el acta. */
  truncatedNote?: string;
  /**
   * Reescribir un acta EXISTENTE (re-ingesta con el audio completo del
   * teléfono): mismo id → mismo .md en el vault y misma fila en Supabase
   * (upsert por local_key). Sin esto el id sale de fecha+título (acta nueva).
   */
  rewrite?: {
    id: string;
    /** "## Sugerencias en vivo" tal cual estaba (la sesión ya no existe en memoria). */
    suggestionsMarkdown?: string;
    /** Frontmatter que se conserva (sugerencias_vivo, participantes…). */
    keepFrontmatter?: Record<string, unknown>;
    /** Línea de constancia bajo el título (p.ej. "Transcripción rehecha…"). */
    notice?: string;
  };
}

// ── Helpers de ruta / id / idempotencia ────────────────────────────────

/** El slug real (nombre de carpeta) del proyecto; case-insensitive. */
async function realSlug(slug: string): Promise<string> {
  const p = (await readProjects()).find((x) => x.slug.toLowerCase() === slug.toLowerCase());
  return p?.slug ?? slug;
}

function meetingsDir(realProjectSlug: string): string {
  return join(env.VAULT_PATH, "projects", realProjectSlug, "reuniones");
}

/** id de reunión = 2026-07-07-1830-titulo (nombre del archivo sin .md). */
function makeMeetingId(fecha: Date, title: string): string {
  const iso = fecha.toISOString();
  const day = iso.slice(0, 10);
  const hm = iso.slice(11, 16).replace(":", "");
  const tslug =
    title
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "reunion";
  return `${day}-${hm}-${tslug}`;
}

function meetingLocalKey(slug: string, meetingId: string): string {
  return createHash("sha1").update(`${safeName(slug)}|${meetingId}`).digest("hex");
}

function toIso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return v ? String(v) : "";
}

/** mm:ss del momento de la junta en que se sopló una sugerencia. */
function fmtAtMs(atMs: number): string {
  const total = Math.max(0, Math.floor(atMs / 1000));
  const mm = String(Math.floor(total / 60)).padStart(2, "0");
  const ss = String(total % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

/** Sección ## Coach del .md: métricas reales + evaluación (si la hubo). */
function renderCoachBlock(coach: MeetingCoach): string {
  const totalMs = Object.values(coach.metrics.bySpeaker).reduce((a, s) => a + s.talkMs, 0);
  const lines = Object.entries(coach.metrics.bySpeaker)
    .sort(([, a], [, b]) => b.talkMs - a.talkMs)
    .map(([label, s]) => {
      const pct = totalMs > 0 ? Math.round((s.talkMs / totalMs) * 100) : 0;
      const self = label === coach.metrics.selfSpeaker ? " (yo)" : "";
      return `- **${label}${self}**: ${pct}% del tiempo · ${s.wpm} wpm · ${s.fillers} muletillas`;
    });
  const perf = coach.performance
    ? `
**Desempeño: ${coach.performance.score}/10**
${coach.performance.highlights.map((h) => `- ✓ ${h}`).join("\n")}
${coach.performance.improvements.map((i) => `- △ ${i}`).join("\n")}
`
    : "";
  return `## Coach
${lines.join("\n")}
${perf}
`;
}

function summaryFromFrontmatter(
  id: string,
  slug: string,
  data: Record<string, unknown>,
): MeetingSummary {
  const acc = Array.isArray(data.accionables) ? data.accionables.length : 0;
  const fuente = String(data.fuente ?? "upload");
  return {
    id,
    project_slug: slug,
    title: String(data.titulo ?? data.title ?? id),
    fecha: toIso(data.fecha),
    source: (["audio", "upload", "paste", "live"].includes(fuente)
      ? fuente
      : "upload") as MeetingSource,
    stt_provider: data.stt ? String(data.stt) : null,
    duracion_min: typeof data.duracion_min === "number" ? data.duracion_min : null,
    accionables_count: acc,
    ...(data.client === "phone" || data.client === "web" ? { client: data.client } : {}),
    // Sin `decisiones` en el frontmatter el acta es de antes del análisis
    // estructurado: los conteos se omiten (no es lo mismo que cero).
    ...(Array.isArray(data.decisiones)
      ? {
          decisiones_count: data.decisiones.length,
          compromisos_count: Array.isArray(data.compromisos) ? data.compromisos.length : 0,
          preguntas_count: Array.isArray(data.preguntas) ? data.preguntas.length : 0,
        }
      : {}),
    ...(data.proyecto_inferido ? { proyecto_inferido: true } : {}),
  };
}

// ── Escritura: archivo de reunión + accionables a Tareas Pendientes ────

/**
 * Escribe la reunión como markdown en el vault y la espeja a Supabase.
 * Devuelve la reunión completa (con ids de accionables).
 */
export async function saveMeeting(draft: MeetingDraft): Promise<Meeting> {
  const slug = await realSlug(draft.projectSlug);
  const id = draft.rewrite?.id ?? makeMeetingId(draft.fecha, draft.title);
  const dir = meetingsDir(slug);
  await mkdir(dir, { recursive: true });
  const path = join(dir, `${id}.md`);

  const actionables: MeetingActionable[] = draft.actionables.slice(0, MAX_ACTIONABLES).map((a, idx) => ({
    id: `${id}#${idx}`,
    idx,
    title: a.title,
    one_liner: a.one_liner,
    exec_prompt: a.exec_prompt,
    taskId: null, // se decide en el triage
  }));

  const duracion_min = draft.durationSec != null ? Math.round(draft.durationSec / 60) : null;
  const liveSuggestions = draft.liveSuggestions ?? [];
  const frontmatter = {
    ...(draft.rewrite?.keepFrontmatter ?? {}),
    tipo: "reunion",
    proyecto: slug,
    titulo: draft.title,
    fecha: draft.fecha.toISOString(),
    fuente: draft.source,
    stt: draft.sttProvider ?? null,
    duracion_min,
    participantes: draft.participants?.length ? draft.participants : (draft.outcomes?.people ?? []),
    tags: ["reunion"],
    // Estructurado para leer los accionables de vuelta sin re-parsear el cuerpo.
    accionables: actionables.map((a) => ({
      title: a.title,
      one_liner: a.one_liner,
      exec_prompt: a.exec_prompt,
    })),
    // Solo las juntas EN VIVO llevan el conteo (regla: sin fuente, sin campo).
    ...(liveSuggestions.length ? { sugerencias_vivo: liveSuggestions.length } : {}),
    // Coach estructurado (leerlo de vuelta sin re-parsear el cuerpo).
    ...(draft.coach ? { coach: draft.coach } : {}),
    ...(draft.client ? { client: draft.client } : {}),
    // Lo que dejó la junta, estructurado: de aquí sale el resumen del día.
    ...(draft.outcomes ? outcomesFrontmatter(draft.outcomes) : {}),
    ...(draft.projectInferred
      ? { proyecto_inferido: true, proyecto_inferido_por: draft.projectInferred.reason }
      : {}),
  };

  // Lo que el copiloto sopló durante la junta, con su minuto (mm:ss): queda
  // entre Accionables y Transcripción para leerse como cronología del acta.
  const suggestionsBlock = draft.rewrite?.suggestionsMarkdown
    ? draft.rewrite.suggestionsMarkdown
    : liveSuggestions.length
    ? `## Sugerencias en vivo
${liveSuggestions
  .map(
    (sg) =>
      `- **[${sg.kind}${sg.angle ? ` · ${sg.angle}` : ""} · ${fmtAtMs(sg.atMs)}]** ${sg.text.replace(/\n+/g, " · ")} — _${sg.why}_`,
  )
  .join("\n")}

`
    : "";

  const coachBlock = draft.coach ? renderCoachBlock(draft.coach) : "";

  const notices = [
    draft.rewrite?.notice,
    draft.projectInferred
      ? `Grabada sin proyecto: Hermes la puso aquí (${draft.projectInferred.reason}). Si no es, muévela desde el detalle de la junta.`
      : undefined,
    draft.truncatedNote,
  ].filter(Boolean);
  const notice = notices.length ? `${notices.map((n) => `> ${n}`).join("\n>\n")}\n\n` : "";
  const body = `# ${draft.title}

${notice}## Resumen
${draft.summary.trim()}

${outcomesMarkdown(draft.outcomes)}## Accionables
${actionables.map((a) => `- [ ] ${a.title} — ${a.one_liner}`).join("\n")}

${suggestionsBlock}${coachBlock}${draft.review ?? ""}## Transcripción
${draft.transcript.trim()}
`;
  await writeFile(path, matter.stringify(body, yamlSafe(frontmatter)), "utf8");

  // Los accionables NO se anexan al vault aquí: se decide en el triage (cada uno
  // → ejecutar / pendiente / ignorar), que crea la tarea y su espejo si aplica.
  const meeting: Meeting = {
    ...summaryFromFrontmatter(id, slug, frontmatter as unknown as Record<string, unknown>),
    summary: draft.summary,
    transcript: draft.transcript,
    actionables,
    participantes: frontmatter.participantes,
    vault_path: path,
    coach: draft.coach,
    outcomes: draft.outcomes,
  };

  void mirrorMeeting(meeting, draft.durationSec ?? null);
  return meeting;
}

// ── Lectura ────────────────────────────────────────────────────────────

/** Historial de reuniones de un proyecto, de la más reciente a la más vieja. */
export async function listMeetings(slugIn: string): Promise<MeetingSummary[]> {
  const slug = await realSlug(slugIn);
  let files: string[];
  try {
    files = (await readdir(meetingsDir(slug))).filter((f) => f.endsWith(".md"));
  } catch {
    return []; // sin reuniones todavía
  }
  const out: MeetingSummary[] = [];
  for (const f of files) {
    try {
      const { data } = matter(await readFile(join(meetingsDir(slug), f), "utf8"));
      out.push(summaryFromFrontmatter(f.replace(/\.md$/, ""), slug, data));
    } catch {
      /* archivo corrupto: lo salteamos */
    }
  }
  return out.sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
}

/** Detalle de una reunión (resumen + accionables + transcripción). */
export async function getMeeting(slugIn: string, id: string): Promise<Meeting | null> {
  const slug = await realSlug(slugIn);
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) return null;
  const path = join(meetingsDir(slug), `${safeId}.md`);
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch {
    return null;
  }
  const { data, content } = matter(raw);
  const summary = extractSection(content, /^#{1,3}\s*.*Resumen/i);
  const transcript = extractSection(content, /^#{1,3}\s*.*Transcripci/i);
  const fm = Array.isArray(data.accionables) ? (data.accionables as Record<string, unknown>[]) : [];
  let actionables: MeetingActionable[] = fm.slice(0, MAX_ACTIONABLES).map((a, idx) => ({
    id: `${safeId}#${idx}`,
    idx,
    title: String(a.title ?? ""),
    one_liner: String(a.one_liner ?? ""),
    exec_prompt: String(a.exec_prompt ?? a.title ?? ""),
    taskId: null,
  }));
  actionables = await overlayTaskState(safeId, actionables);
  return {
    ...summaryFromFrontmatter(safeId, slug, data),
    summary,
    transcript,
    actionables,
    participantes: Array.isArray(data.participantes) ? data.participantes.map(String) : undefined,
    vault_path: path,
    coach:
      data.coach && typeof data.coach === "object" ? (data.coach as Meeting["coach"]) : undefined,
    outcomes: normalizeOutcomes(data),
  };
}

// ── Reescritura de un acta existente (audio completo del teléfono) ─────

/** Lo que una re-ingesta tiene que conservar del acta en vivo. */
export interface MeetingRewriteBase {
  slug: string;
  id: string;
  title: string;
  fecha: Date;
  client?: LiveClientKind;
  coach?: MeetingCoach;
  /** "## Sugerencias en vivo" crudo (con su título), o "" si no había. */
  suggestionsMarkdown: string;
  /** "## Repaso" crudo de la reunión de equipo, o "". */
  reviewMarkdown: string;
  keepFrontmatter: Record<string, unknown>;
  /** Accionables ya triados (hay tareas con meeting_idx): no se pueden reemplazar. */
  actionables: { title: string; one_liner: string; exec_prompt: string }[];
  triaged: boolean;
  /** Origen, STT y duración del acta (un re-análisis no los cambia). */
  source?: string;
  sttProvider?: string | null;
  durationSec?: number | null;
}

/** Bloque `## <título>` completo hasta el siguiente `## ` (los `###` van adentro). */
/**
 * El YAML del frontmatter no admite `undefined` (gray-matter lanza "unacceptable
 * kind of an object to dump"). El coach de una junta SIN «soy yo» lleva
 * `selfSpeaker: undefined` (y `performance: undefined`): el acta entera se
 * perdía al escribirla. Se quitan las llaves vacías en cualquier nivel.
 */
export function yamlSafe<T>(value: T): T {
  if (Array.isArray(value)) return value.filter((v) => v !== undefined).map(yamlSafe) as T;
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, yamlSafe(v)]),
    ) as T;
  }
  return value;
}

export function extractH2Block(content: string, title: RegExp): string {
  const lines = content.split("\n");
  const start = lines.findIndex((l) => /^##\s/.test(l) && title.test(l));
  if (start === -1) return "";
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return `${lines.slice(start, end).join("\n").trim()}\n\n`;
}

export async function readMeetingForRewrite(
  slugIn: string,
  id: string,
): Promise<MeetingRewriteBase | null> {
  const slug = await realSlug(slugIn);
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) return null;
  let raw: string;
  try {
    raw = await readFile(join(meetingsDir(slug), `${safeId}.md`), "utf8");
  } catch {
    return null;
  }
  const { data, content } = matter(raw);
  const fm = Array.isArray(data.accionables) ? (data.accionables as Record<string, unknown>[]) : [];
  const keep: Record<string, unknown> = {};
  for (const k of [
    "sugerencias_vivo",
    "participantes",
    "proyecto_inferido",
    "proyecto_inferido_por",
    "audio_telefono",
    "audio_job",
    "transcripcion_rehecha",
    "movida_de",
  ])
    if (data[k] != null) keep[k] = data[k];
  return {
    slug,
    id: safeId,
    title: String(data.titulo ?? data.title ?? safeId),
    fecha: new Date(toIso(data.fecha) || Date.now()),
    client: data.client === "phone" || data.client === "web" ? data.client : undefined,
    coach: data.coach && typeof data.coach === "object" ? (data.coach as MeetingCoach) : undefined,
    suggestionsMarkdown: extractH2Block(content, /Sugerencias en vivo/i),
    reviewMarkdown: extractH2Block(content, /Repaso/i),
    keepFrontmatter: keep,
    actionables: fm.slice(0, MAX_ACTIONABLES).map((a) => ({
      title: String(a.title ?? ""),
      one_liner: String(a.one_liner ?? ""),
      exec_prompt: String(a.exec_prompt ?? a.title ?? ""),
    })),
    triaged: (await tasksForMeeting(safeId)).length > 0,
    source: data.fuente ? String(data.fuente) : undefined,
    sttProvider: data.stt ? String(data.stt) : null,
    durationSec: typeof data.duracion_min === "number" ? data.duracion_min * 60 : null,
  };
}

/**
 * Agrega campos al frontmatter de un acta sin tocar el cuerpo (p.ej. el audio
 * de custodia que llegó del teléfono). false si el acta no existe.
 */
export async function annotateMeeting(
  slugIn: string,
  id: string,
  fields: Record<string, unknown>,
): Promise<boolean> {
  const slug = await realSlug(slugIn);
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) return false;
  const path = join(meetingsDir(slug), `${safeId}.md`);
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch {
    return false;
  }
  const { data, content } = matter(raw);
  await writeFile(path, matter.stringify(content, yamlSafe({ ...data, ...fields })), "utf8");
  return true;
}

// ── Exportación (descargas del detalle de reunión) ─────────────────────

/**
 * El .md crudo del vault: el acta COMPLETA (resumen, accionables, sugerencias
 * en vivo, coach y transcripción). Es lo que se baja como "junta completa" —
 * se sirve tal cual para que el archivo descargado sea idéntico a la verdad.
 */
export async function readMeetingMarkdown(slugIn: string, id: string): Promise<string | null> {
  const slug = await realSlug(slugIn);
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) return null;
  try {
    return await readFile(join(meetingsDir(slug), `${safeId}.md`), "utf8");
  } catch {
    return null;
  }
}

/**
 * Transcripción como .txt: cabecera mínima de contexto + el texto sin el
 * markdown de los hablantes (`**Hablante 0:**` → `Hablante 0:`), que en un
 * archivo de texto plano es ruido.
 */
export function renderTranscriptTxt(m: Meeting): string {
  const meta = [
    m.project_slug,
    m.fecha.slice(0, 10),
    m.duracion_min ? `${m.duracion_min} min` : null,
    m.stt_provider ?? null,
  ].filter(Boolean);
  const head = [
    m.title,
    meta.join(" · "),
    m.participantes?.length ? `Participantes: ${m.participantes.join(", ")}` : null,
  ].filter(Boolean) as string[];
  const body = (m.transcript || "").trim().replace(/\*\*(.+?)\*\*/g, "$1");
  return `${head.join("\n")}\n${"-".repeat(60)}\n\n${body}\n`;
}

// ── Espejo + estado en Supabase ────────────────────────────────────────

// La columna `outcomes` llega con la migración 026. Mientras no esté aplicada
// el espejo sigue funcionando sin ella (la verdad es el .md del vault): se
// prueba una vez, se avisa una vez y no se reintenta en cada junta.
let outcomesColumn: boolean | null = null;
let outcomesColumnAt = 0;
/** Tras un "no existe" se vuelve a probar a la media hora (la migración se aplica sin reiniciar). */
const OUTCOMES_RETRY_MS = 30 * 60_000;

async function mirrorMeeting(m: Meeting, durationSec: number | null): Promise<void> {
  if (!supabase) return;
  const key = meetingLocalKey(m.project_slug, m.id);
  const embedding = await embed(m.summary);
  const row: Record<string, unknown> = {
    local_key: key,
    meeting_id: m.id,
    project_slug: safeName(m.project_slug),
    title: m.title,
    meeting_date: m.fecha,
    transcript: m.transcript,
    summary: m.summary,
    summary_embedding: embedding,
    duration_sec: durationSec,
    source: m.source,
    stt_provider: m.stt_provider ?? null,
    participants: m.participantes ?? [],
    machine: env.MACHINE_NAME,
    vault_path: m.vault_path ?? null,
    coach: m.coach ?? null,
  };
  if (outcomesColumn === false && Date.now() - outcomesColumnAt > OUTCOMES_RETRY_MS) outcomesColumn = null;
  if (outcomesColumn !== false && m.outcomes) {
    const { error } = await supabase
      .from("meetings")
      .upsert({ ...row, outcomes: m.outcomes }, { onConflict: "local_key" });
    if (!error) {
      outcomesColumn = true;
      return;
    }
    if (!/outcomes/i.test(error.message)) {
      console.error("[meetings] espejo meeting:", error.message);
      return;
    }
    outcomesColumn = false;
    outcomesColumnAt = Date.now();
    console.warn("[meetings] Supabase aún no tiene meetings.outcomes (migración 026): espejo sin decisiones.");
  }
  const { error } = await supabase.from("meetings").upsert(row, { onConflict: "local_key" });
  if (error) console.error("[meetings] espejo meeting:", error.message);
}

/** Superpone el estado de triage (tarea creada) sobre los accionables del .md. */
async function overlayTaskState(
  meetingId: string,
  actionables: MeetingActionable[],
): Promise<MeetingActionable[]> {
  const tasks = await tasksForMeeting(meetingId);
  if (!tasks.length) return actionables;
  const byIdx = new Map(tasks.map((t) => [t.meeting_idx ?? -1, t]));
  return actionables.map((a) => {
    const t = byIdx.get(a.idx);
    if (!t) return a;
    // Triage Linear-first: la fila-puente guarda la URL del issue en `detail`
    // — de ahí sale el chip "RUL-x ↗" del detalle de la reunión.
    const linear = (t.detail ?? "").match(/linear\.app\/[^/]+\/issue\/([A-Za-z0-9]+-\d+)/);
    return {
      ...a,
      taskId: t.id,
      status: t.status,
      run_id: t.run_id ?? null,
      linear_identifier: linear?.[1] ?? null,
      linear_url: linear ? t.detail : null,
    };
  });
}

// ── Búsqueda semántica ─────────────────────────────────────────────────

export interface MeetingSearchHit extends MeetingSummary {
  summary?: string;
  similarity?: number;
}

export async function searchMeetings(
  query: string,
  project?: string,
  limit = 8,
): Promise<MeetingSearchHit[]> {
  if (!supabase) return [];
  const embedding = await embed(query);
  const hit = (r: Record<string, unknown>): MeetingSearchHit => ({
    id: String(r.meeting_id),
    project_slug: String(r.project_slug),
    title: String(r.title),
    fecha: toIso(r.meeting_date),
    source: "upload",
    accionables_count: 0,
    summary: r.summary ? String(r.summary) : undefined,
    similarity: typeof r.similarity === "number" ? r.similarity : undefined,
  });
  if (embedding) {
    const { data, error } = await supabase.rpc("match_meetings", {
      query_embedding: embedding,
      match_count: limit,
      filter_project: project ?? null,
    });
    if (!error && data) return (data as Record<string, unknown>[]).map(hit);
    if (error) console.error("[meetings] match_meetings:", error.message);
  }
  // Fallback sin embeddings: texto plano + recencia.
  let q = supabase
    .from("meetings")
    .select("meeting_id,project_slug,title,summary,meeting_date")
    .ilike("summary", `%${query}%`)
    .order("meeting_date", { ascending: false })
    .limit(limit);
  if (project) q = q.eq("project_slug", project);
  const { data } = await q;
  return (data ?? []).map(hit);
}

// ── Varias juntas a la vez: recientes y rango (resumen del día) ────────

/** Carpetas de `projects/` que tienen `reuniones/` (incluye `sin-proyecto`, que no es un proyecto). */
async function meetingFolders(): Promise<string[]> {
  try {
    const dirs = await readdir(join(env.VAULT_PATH, "projects"), { withFileTypes: true });
    return dirs.filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return [];
  }
}

/**
 * Juntas de TODOS los proyectos desde `since`, la más reciente primero. El id
 * del archivo empieza con la fecha UTC del acta, así que lo viejo se descarta
 * por nombre sin abrir el archivo (hay cientos de actas).
 */
export async function listRecentMeetings(since: Date, limit = 60): Promise<MeetingSummary[]> {
  if (!env.VAULT_PATH) return [];
  // Un día de margen: la fecha del nombre es UTC y la del acta puede ser de pared.
  const floor = new Date(since.getTime() - 86_400_000).toISOString().slice(0, 10);
  const names = new Map((await readProjects()).map((p) => [p.slug, p.name]));
  const out: MeetingSummary[] = [];
  for (const slug of await meetingFolders()) {
    let files: string[];
    try {
      files = (await readdir(meetingsDir(slug))).filter((f) => f.endsWith(".md") && f.slice(0, 10) >= floor);
    } catch {
      continue;
    }
    for (const f of files) {
      try {
        const { data } = matter(await readFile(join(meetingsDir(slug), f), "utf8"));
        const m = summaryFromFrontmatter(f.replace(/\.md$/, ""), slug, data);
        if (m.fecha && new Date(m.fecha) >= since) out.push({ ...m, project_name: names.get(slug) ?? slug });
      } catch {
        /* archivo corrupto: lo salteamos */
      }
    }
  }
  return out.sort((a, b) => (a.fecha < b.fecha ? 1 : -1)).slice(0, limit);
}

/** Actas completas de un rango (para el resumen): de un proyecto o de todos. */
export async function meetingsInRange(from: Date, to: Date, project?: string): Promise<Meeting[]> {
  const slug = project ? await realSlug(project) : undefined;
  const list = (await listRecentMeetings(from, 500)).filter(
    (m) => new Date(m.fecha) < to && (!slug || m.project_slug === slug),
  );
  const out: Meeting[] = [];
  for (const m of list) {
    const full = await getMeeting(m.project_slug, m.id);
    if (full) out.push({ ...full, project_name: m.project_name });
  }
  return out;
}

// ── Mover un acta de proyecto ──────────────────────────────────────────

export class MoveError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409,
  ) {
    super(message);
  }
}

/**
 * Cambia un acta de proyecto (la grabación sin proyecto que Hermes ubicó mal,
 * o una que se grabó con el proyecto equivocado). Mueve el .md, corrige el
 * frontmatter y rehace el espejo. Con accionables ya triados no se mueve: sus
 * tareas e issues de Linear quedaron en el proyecto viejo.
 */
export async function moveMeeting(fromIn: string, id: string, toIn: string): Promise<Meeting> {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safeId) throw new MoveError("id de junta inválido", 400);
  const from = await realSlug(fromIn);
  const target = (await readProjects()).find((p) => p.slug.toLowerCase() === toIn.trim().toLowerCase());
  if (!target) throw new MoveError(`el proyecto "${toIn}" no existe en el vault`, 404);
  const to = target.slug;
  if (to === from) throw new MoveError("la junta ya está en ese proyecto", 400);

  const src = join(meetingsDir(from), `${safeId}.md`);
  let raw: string;
  try {
    raw = await readFile(src, "utf8");
  } catch {
    throw new MoveError("junta no encontrada", 404);
  }
  if ((await tasksForMeeting(safeId)).length > 0) {
    throw new MoveError(
      "Esta junta ya tiene accionables decididos (tareas o issues en el proyecto actual): no se mueve sola.",
      409,
    );
  }
  const dest = join(meetingsDir(to), `${safeId}.md`);
  try {
    await readFile(dest, "utf8");
    throw new MoveError("ya hay una junta con ese id en el proyecto destino", 409);
  } catch (e) {
    if (e instanceof MoveError) throw e;
  }

  const { data, content } = matter(raw);
  const next: Record<string, unknown> = { ...data, proyecto: to, movida_de: from };
  // Lo eligió una persona: deja de ser una suposición de Hermes.
  delete next.proyecto_inferido;
  delete next.proyecto_inferido_por;
  const body = content.replace(/^> Grabada sin proyecto: Hermes la puso aquí[^\n]*\n(?:>\n)?\n?/m, "");
  await mkdir(meetingsDir(to), { recursive: true });
  await writeFile(dest, matter.stringify(body, yamlSafe(next)), "utf8");
  await rm(src, { force: true });

  if (supabase) {
    const { error } = await supabase.from("meetings").delete().eq("local_key", meetingLocalKey(from, safeId));
    if (error) console.error("[meetings] mover: no pude borrar el espejo viejo:", error.message);
  }
  const moved = await getMeeting(to, safeId);
  if (!moved) throw new MoveError("la junta se movió pero no se pudo leer de vuelta", 404);
  void mirrorMeeting(moved, moved.duracion_min != null ? moved.duracion_min * 60 : null);
  return moved;
}
