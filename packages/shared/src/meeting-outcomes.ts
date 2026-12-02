/**
 * Lo que DEJA una junta, más allá del resumen: decisiones, compromisos por
 * persona, preguntas abiertas y riesgos. Con dos accionables y un párrafo no
 * se podía planear: después de tres juntas en un día no había dónde leer
 * "qué quedó decidido y quién debe qué".
 *
 * Todo aquí es puro (sin disco, sin red, sin reloj): lo usan el ingest (para
 * limpiar lo que manda el modelo), el almacén (frontmatter + cuerpo del .md),
 * el resumen del día (`buildDigest`) y la web. Tests en
 * `apps/agent/src/meetings/outcomes.test.ts`.
 */

export interface MeetingDecision {
  /** Qué se decidió, en una frase que se entiende sola. */
  text: string;
  /** Quién la tomó o la cerró, si se dijo. */
  by?: string;
}

export interface MeetingCommitment {
  /** Quién se comprometió (nombre como se oyó en la junta). */
  who: string;
  what: string;
  /** Para cuándo, tal como se dijo ("hoy a las 6", "antes del build"). */
  when?: string;
}

export interface MeetingOutcomes {
  decisions: MeetingDecision[];
  commitments: MeetingCommitment[];
  /** Preguntas que quedaron sin responder. */
  questions: string[];
  risks: string[];
  /** Personas que hablaron o fueron nombradas como parte de la junta. */
  people: string[];
}

/** Accionables ejecutables por acta (antes eran exactamente 2). */
export const MAX_ACTIONABLES = 4;

export const OUTCOME_CAPS = {
  decisions: 10,
  commitments: 14,
  questions: 8,
  risks: 6,
  people: 12,
} as const;

const clean = (v: unknown, max = 400): string =>
  typeof v === "string" || typeof v === "number"
    ? String(v).replace(/\s+/g, " ").trim().slice(0, max)
    : "";

const rec = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Clave para comparar textos sin tildes, mayúsculas ni puntuación. */
export function textKey(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function uniqueBy<T>(list: T[], key: (t: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of list) {
    const k = key(item);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  return out;
}

/**
 * Acepta lo que mande el modelo (llaves en inglés) o lo que se lea del
 * frontmatter del vault (llaves en español), y devuelve la forma canónica.
 * `undefined` = no había nada estructurado (acta vieja): no es lo mismo que
 * "una junta sin decisiones".
 */
export function normalizeOutcomes(raw: unknown): MeetingOutcomes | undefined {
  const o = rec(raw);
  if (!o) return undefined;
  const has = ["decisions", "decisiones", "commitments", "compromisos", "questions", "preguntas", "risks", "riesgos", "people", "personas"].some(
    (k) => Array.isArray(o[k]),
  );
  if (!has) return undefined;

  const decisions = uniqueBy(
    arr(o.decisions ?? o.decisiones)
      .map((d): MeetingDecision | null => {
        if (typeof d === "string") return clean(d) ? { text: clean(d) } : null;
        const r = rec(d);
        if (!r) return null;
        const text = clean(r.text ?? r.texto ?? r.decision);
        const by = clean(r.by ?? r.por ?? r.quien, 60);
        return text ? { text, ...(by ? { by } : {}) } : null;
      })
      .filter((d): d is MeetingDecision => !!d),
    (d) => textKey(d.text),
  ).slice(0, OUTCOME_CAPS.decisions);

  const commitments = uniqueBy(
    arr(o.commitments ?? o.compromisos)
      .map((c): MeetingCommitment | null => {
        const r = rec(c);
        if (!r) return null;
        const who = clean(r.who ?? r.quien, 60);
        const what = clean(r.what ?? r.que);
        const when = clean(r.when ?? r.cuando, 80);
        // Un compromiso sin dueño no es un compromiso: es un deseo.
        return who && what ? { who, what, ...(when ? { when } : {}) } : null;
      })
      .filter((c): c is MeetingCommitment => !!c),
    (c) => `${textKey(c.who)}|${textKey(c.what)}`,
  ).slice(0, OUTCOME_CAPS.commitments);

  const strings = (v: unknown, cap: number, max = 300) =>
    uniqueBy(
      arr(v)
        .map((s) => clean(rec(s)?.text ?? rec(s)?.texto ?? s, max))
        .filter(Boolean),
      textKey,
    ).slice(0, cap);

  return {
    decisions,
    commitments,
    questions: strings(o.questions ?? o.preguntas, OUTCOME_CAPS.questions),
    risks: strings(o.risks ?? o.riesgos, OUTCOME_CAPS.risks),
    // "Hablante 0" es una etiqueta del transcriptor, no una persona.
    people: strings(o.people ?? o.personas, OUTCOME_CAPS.people, 60).filter((p) => !isSpeakerLabel(p)),
  };
}

/** Etiquetas genéricas de hablante del STT ("Hablante 2", "Speaker B"). */
export const isSpeakerLabel = (name: string): boolean =>
  /^(hablante|speaker|voz|persona)\s*[a-z0-9]{0,2}$/i.test(name.trim());

export function outcomesEmpty(o: MeetingOutcomes | undefined | null): boolean {
  return !o || o.decisions.length + o.commitments.length + o.questions.length + o.risks.length === 0;
}

/** Frontmatter del acta (llaves en español: el vault lo lee una persona). */
export function outcomesFrontmatter(o: MeetingOutcomes): Record<string, unknown> {
  return {
    decisiones: o.decisions.map((d) => ({ texto: d.text, ...(d.by ? { por: d.by } : {}) })),
    compromisos: o.commitments.map((c) => ({
      quien: c.who,
      que: c.what,
      ...(c.when ? { cuando: c.when } : {}),
    })),
    preguntas: o.questions,
    riesgos: o.risks,
  };
}

/** Compromisos agrupados por persona; el dueño primero, luego por cantidad. */
export function commitmentsByPerson<T extends MeetingCommitment>(
  list: T[],
  owner?: OwnerNames,
): { who: string; mine: boolean; items: T[] }[] {
  const groups = new Map<string, { who: string; mine: boolean; items: T[] }>();
  for (const c of list) {
    const mine = isOwner(c.who, owner);
    const key = mine ? "\u0000owner" : textKey(c.who);
    const g = groups.get(key) ?? { who: mine && owner?.name ? owner.name : c.who, mine, items: [] };
    g.items.push(c);
    groups.set(key, g);
  }
  return [...groups.values()].sort(
    (a, b) => Number(b.mine) - Number(a.mine) || b.items.length - a.items.length || a.who.localeCompare(b.who),
  );
}

export interface OwnerNames {
  name?: string;
  aliases?: string[];
}

/** ¿Ese nombre es el dueño? ("yo", su nombre o un alias con que le dicen en juntas). */
export function isOwner(who: string, owner?: OwnerNames): boolean {
  const k = textKey(who);
  if (!k) return false;
  if (k === "yo") return true;
  const names = [owner?.name, ...(owner?.aliases ?? [])].map((n) => textKey(n ?? "")).filter(Boolean);
  return names.some((n) => k === n || k.split(" ").includes(n));
}

/** Secciones del cuerpo del .md (van entre Resumen y Accionables). "" si no hay nada. */
export function outcomesMarkdown(o: MeetingOutcomes | undefined | null): string {
  if (!o || outcomesEmpty(o)) return "";
  const parts: string[] = [];
  if (o.decisions.length) {
    parts.push(`## Decisiones\n${o.decisions.map((d) => `- ${d.text}${d.by ? ` — _${d.by}_` : ""}`).join("\n")}`);
  }
  if (o.commitments.length) {
    parts.push(
      `## Compromisos\n${o.commitments
        .map((c) => `- **${c.who}**: ${c.what}${c.when ? ` (${c.when})` : ""}`)
        .join("\n")}`,
    );
  }
  if (o.questions.length) parts.push(`## Preguntas abiertas\n${o.questions.map((q) => `- ${q}`).join("\n")}`);
  if (o.risks.length) parts.push(`## Riesgos\n${o.risks.map((r) => `- ${r}`).join("\n")}`);
  return `${parts.join("\n\n")}\n\n`;
}

// ── Resumen de varias juntas (el día de un proyecto) ───────────────────

export interface DigestInput {
  id: string;
  project_slug: string;
  title: string;
  /** ISO. */
  fecha: string;
  duracion_min?: number | null;
  summary?: string;
  outcomes?: MeetingOutcomes;
  actionables?: {
    idx: number;
    title: string;
    one_liner: string;
    status?: string | null;
    linear_identifier?: string | null;
  }[];
}

interface FromMeeting {
  meetingId: string;
  meetingTitle: string;
  project_slug: string;
  fecha: string;
}

export interface MeetingDigest {
  meetings: {
    id: string;
    project_slug: string;
    title: string;
    fecha: string;
    duracion_min: number | null;
    summary: string;
    /** false = acta de antes de este análisis: sin decisiones ni compromisos que leer. */
    analyzed: boolean;
  }[];
  decisions: (MeetingDecision & FromMeeting)[];
  commitments: { who: string; mine: boolean; items: (MeetingCommitment & FromMeeting)[] }[];
  questions: ({ text: string } & FromMeeting)[];
  risks: ({ text: string } & FromMeeting)[];
  /** Accionables que aún nadie decidió (ni Linear, ni ejecutar, ni ignorar). */
  undecided: ({ idx: number; title: string; one_liner: string } & FromMeeting)[];
  totalMinutes: number;
  /** Actas sin análisis estructurado (viejas): el resumen no las cuenta completas. */
  unanalyzed: number;
}

/** Respuesta de `GET /meetings/digest`: el resumen + su rango + su lectura en markdown. */
export interface MeetingDigestResponse extends MeetingDigest {
  project: string | null;
  project_name: string | null;
  /** Primer y último día del rango (AAAA-MM-DD, zona del dueño). */
  from: string;
  to: string;
  markdown: string;
}

/**
 * Junta varias actas en una sola lectura, de la más vieja a la más nueva. Si
 * la misma decisión o pregunta aparece en dos juntas, gana la ÚLTIMA (la
 * versión más reciente de lo acordado). Una pregunta que una junta posterior
 * convirtió en decisión con el mismo texto deja de estar abierta.
 */
export function buildDigest(input: DigestInput[], owner?: OwnerNames): MeetingDigest {
  const meetings = [...input].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  const decisions = new Map<string, MeetingDecision & FromMeeting>();
  const questions = new Map<string, { text: string } & FromMeeting>();
  const risks = new Map<string, { text: string } & FromMeeting>();
  const commitments = new Map<string, MeetingCommitment & FromMeeting>();
  const undecided: MeetingDigest["undecided"] = [];
  let totalMinutes = 0;
  let unanalyzed = 0;

  for (const m of meetings) {
    const from: FromMeeting = {
      meetingId: m.id,
      meetingTitle: m.title,
      project_slug: m.project_slug,
      fecha: m.fecha,
    };
    totalMinutes += m.duracion_min ?? 0;
    if (!m.outcomes) unanalyzed++;
    for (const d of m.outcomes?.decisions ?? []) {
      const k = textKey(d.text);
      decisions.delete(k); // reinsertar = queda en el orden de la junta más reciente
      decisions.set(k, { ...d, ...from });
      questions.delete(k);
    }
    for (const c of m.outcomes?.commitments ?? []) {
      const k = `${isOwner(c.who, owner) ? "owner" : textKey(c.who)}|${textKey(c.what)}`;
      commitments.delete(k);
      commitments.set(k, { ...c, ...from });
    }
    for (const q of m.outcomes?.questions ?? []) {
      const k = textKey(q);
      if (decisions.has(k)) continue;
      questions.delete(k);
      questions.set(k, { text: q, ...from });
    }
    for (const r of m.outcomes?.risks ?? []) {
      const k = textKey(r);
      risks.delete(k);
      risks.set(k, { text: r, ...from });
    }
    for (const a of m.actionables ?? []) {
      if (!a.status) undecided.push({ idx: a.idx, title: a.title, one_liner: a.one_liner, ...from });
    }
  }

  return {
    meetings: meetings.map((m) => ({
      id: m.id,
      project_slug: m.project_slug,
      title: m.title,
      fecha: m.fecha,
      duracion_min: m.duracion_min ?? null,
      summary: m.summary ?? "",
      analyzed: !!m.outcomes,
    })),
    decisions: [...decisions.values()],
    commitments: commitmentsByPerson([...commitments.values()], owner),
    questions: [...questions.values()],
    risks: [...risks.values()],
    undecided,
    totalMinutes,
    unanalyzed,
  };
}

/** HH:MM de un ISO en la zona dada (por defecto la de la máquina). */
export function clockOf(iso: string, timeZone?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("es-CO", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(d);
}

/** AAAA-MM-DD de un ISO en la zona dada: "las juntas de hoy" es hoy en la pared, no en UTC. */
export function dayKeyOf(iso: string | Date, timeZone?: string): string {
  const d = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone }).format(d);
}

/**
 * El resumen en markdown: lo lee el dueño y lo lee el modelo (tool
 * `meetings_digest`). Nada de relleno: una sección sin datos no sale.
 */
export function digestMarkdown(
  d: MeetingDigest,
  opts: { title?: string; timeZone?: string; summaries?: boolean } = {},
): string {
  if (!d.meetings.length) return `${opts.title ? `# ${opts.title}\n\n` : ""}Sin juntas en ese rango.`;
  const tz = opts.timeZone;
  const multiDay = new Set(d.meetings.map((m) => dayKeyOf(m.fecha, tz))).size > 1;
  const stamp = (iso: string) => (multiDay ? `${dayKeyOf(iso, tz).slice(5)} ${clockOf(iso, tz)}` : clockOf(iso, tz));
  const src = (f: FromMeeting) => (d.meetings.length > 1 ? ` _(${stamp(f.fecha)} · ${f.meetingTitle})_` : "");
  const out: string[] = [];
  if (opts.title) out.push(`# ${opts.title}`);

  out.push(
    `## Juntas (${d.meetings.length}${d.totalMinutes ? ` · ${d.totalMinutes} min` : ""})\n${d.meetings
      .map((m) => {
        const head = `- **${stamp(m.fecha)}** ${m.title}${m.duracion_min ? ` · ${m.duracion_min} min` : ""}${m.analyzed ? "" : " · sin análisis de decisiones"}`;
        return opts.summaries && m.summary ? `${head}\n  ${m.summary.replace(/\s*\n+\s*/g, " ")}` : head;
      })
      .join("\n")}`,
  );
  if (d.decisions.length) {
    out.push(`## Decisiones (${d.decisions.length})\n${d.decisions.map((x) => `- ${x.text}${x.by ? ` — ${x.by}` : ""}${src(x)}`).join("\n")}`);
  }
  if (d.commitments.length) {
    out.push(
      `## Compromisos\n${d.commitments
        .map(
          (g) =>
            `**${g.who}${g.mine ? " (tú)" : ""}**\n${g.items
              .map((c) => `- ${c.what}${c.when ? ` (${c.when})` : ""}${src(c)}`)
              .join("\n")}`,
        )
        .join("\n\n")}`,
    );
  }
  if (d.questions.length) out.push(`## Preguntas abiertas (${d.questions.length})\n${d.questions.map((q) => `- ${q.text}${src(q)}`).join("\n")}`);
  if (d.risks.length) out.push(`## Riesgos\n${d.risks.map((r) => `- ${r.text}${src(r)}`).join("\n")}`);
  if (d.undecided.length) {
    out.push(`## Accionables sin decidir (${d.undecided.length})\n${d.undecided.map((a) => `- ${a.title} — ${a.one_liner}${src(a)}`).join("\n")}`);
  }
  if (d.unanalyzed) {
    out.push(`> ${d.unanalyzed} acta(s) de este rango son anteriores al análisis de decisiones: solo aportan su resumen.`);
  }
  return out.join("\n\n");
}

// ── Proyecto de una grabación sin proyecto ─────────────────────────────

/** Carpeta del vault para lo que no se pudo asignar (no es un proyecto: no tiene nota). */
export const UNASSIGNED_PROJECT = "sin-proyecto";

export const isUnassigned = (slug: string | null | undefined): boolean =>
  !slug || !slug.trim() || textKey(slug) === textKey(UNASSIGNED_PROJECT);

/**
 * Hora de inicio de una grabación del teléfono a partir de su id
 * (`phone-AAAAMMDD-HHMMSS-xxxx`, hora de pared del teléfono). El acta de una
 * junta subida horas después llevaba la hora de la SUBIDA: la del 9-nov a las
 * 3:19 p. m. quedó fechada el 10 a las 00:04 UTC y salía en el día equivocado.
 * Devuelve los campos de pared; quien llama los interpreta en su zona.
 */
export function wallTimeFromRecordingId(
  id: string,
): { year: number; month: number; day: number; hour: number; minute: number; second: number } | null {
  const m = /(?:^|-)(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(?:-|$)/.exec(id);
  if (!m) return null;
  const [year, month, day, hour, minute, second] = m.slice(1).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return null;
  return { year, month, day, hour, minute, second };
}
