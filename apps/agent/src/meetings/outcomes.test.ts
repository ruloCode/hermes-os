import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildDigest,
  commitmentsByPerson,
  dayKeyOf,
  digestMarkdown,
  isOwner,
  isUnassigned,
  normalizeOutcomes,
  outcomesFrontmatter,
  outcomesMarkdown,
  wallTimeFromRecordingId,
  type DigestInput,
  type ProjectStatus,
} from "@hermes/shared";
import { candidateProjects, resolvePick, transcriptSample } from "./infer-project.js";
import { dayStart } from "./digest.js";
import { recordedAtOf } from "./ingest.js";
import { outcomesLines } from "./meeting-context.js";

const owner = { name: "Rulo", aliases: ["Andrés"] };

test("un acta sin nada estructurado NO es un acta sin decisiones", () => {
  assert.equal(normalizeOutcomes({ titulo: "vieja", accionables: [] }), undefined);
  assert.equal(normalizeOutcomes(null), undefined);
  assert.deepEqual(normalizeOutcomes({ decisiones: [] }), {
    decisions: [],
    commitments: [],
    questions: [],
    risks: [],
    people: [],
  });
});

test("un compromiso sin dueño se descarta; los repetidos se cuentan una vez", () => {
  const o = normalizeOutcomes({
    decisions: [{ text: "Unreal 5.8.4 y no la preview", by: "Celis" }, "  Unreal 5.8.4 y no la preview "],
    commitments: [
      { who: "Ricardo", what: "Subir la base del mapa", when: "hoy a las 6" },
      { who: "", what: "Alguien debería revisar el build" },
      { who: "ricardo", what: "subir la base del mapa." },
    ],
    questions: ["¿Dónde va el repo?"],
    risks: [],
    people: ["Celis", "Hablante 0", "Ricardo", "Speaker B"],
  })!;
  // Las etiquetas del transcriptor no son personas.
  assert.deepEqual(o.people, ["Celis", "Ricardo"]);
  assert.equal(o.decisions.length, 1);
  assert.equal(o.decisions[0].by, "Celis");
  assert.equal(o.commitments.length, 1);
  assert.equal(o.commitments[0].when, "hoy a las 6");
});

test("el frontmatter en español se lee de vuelta igual", () => {
  const o = normalizeOutcomes({
    decisions: [{ text: "Una película por persona", by: "Celis" }],
    commitments: [{ who: "Camilo", what: "Grabar el dev log", when: "cada noche" }],
    questions: ["¿Quién empaqueta?"],
    risks: ["El build en Mac no corre"],
    people: ["Camilo"],
  })!;
  const back = normalizeOutcomes(outcomesFrontmatter(o))!;
  assert.deepEqual(back.decisions, o.decisions);
  assert.deepEqual(back.commitments, o.commitments);
  assert.deepEqual(back.questions, o.questions);
  assert.deepEqual(back.risks, o.risks);
});

test("el cuerpo del acta solo lleva las secciones que tienen algo", () => {
  assert.equal(outcomesMarkdown(normalizeOutcomes({ decisiones: [] })), "");
  const md = outcomesMarkdown(
    normalizeOutcomes({ decisions: [{ text: "Se congela el alcance" }], commitments: [], questions: [], risks: [] }),
  );
  assert.match(md, /^## Decisiones\n- Se congela el alcance\n\n$/);
  assert.doesNotMatch(md, /Compromisos|Riesgos|Preguntas/);
});

test("el dueño se reconoce por nombre, alias o «yo», y va primero", () => {
  assert.ok(isOwner("Yo", owner));
  assert.ok(isOwner("andres", owner));
  assert.ok(isOwner("Rulo Lizcano", owner));
  assert.ok(!isOwner("Ricardo", owner));
  assert.ok(!isOwner("Yolanda", owner));
  const groups = commitmentsByPerson(
    [
      { who: "Ricardo", what: "a" },
      { who: "Ricardo", what: "b" },
      { who: "Andrés", what: "c" },
      { who: "yo", what: "d" },
    ],
    owner,
  );
  assert.equal(groups[0].who, "Rulo");
  assert.ok(groups[0].mine);
  assert.equal(groups[0].items.length, 2);
  assert.equal(groups[1].who, "Ricardo");
});

const meeting = (over: Partial<DigestInput>): DigestInput => ({
  id: "m",
  project_slug: "jam",
  title: "Junta",
  fecha: "2026-11-13T15:00:00.000Z",
  ...over,
});

test("resumen del día: gana la última versión de una decisión y una pregunta decidida deja de estar abierta", () => {
  const d = buildDigest(
    [
      meeting({
        id: "tarde",
        title: "Cierre",
        fecha: "2026-11-13T22:00:00.000Z",
        duracion_min: 20,
        outcomes: normalizeOutcomes({
          decisions: [{ text: "El repo va en GitHub con LFS", by: "Celis" }],
          commitments: [{ who: "Rulo", what: "Montar el harness" }],
          questions: [],
          risks: [],
        }),
        actionables: [
          { idx: 0, title: "Crear el repo", one_liner: "con LFS", status: "pending" },
          { idx: 1, title: "Escribir el manual", one_liner: "una página" },
        ],
      }),
      meeting({
        id: "manana",
        title: "Arranque",
        fecha: "2026-11-13T15:00:00.000Z",
        duracion_min: 10,
        outcomes: normalizeOutcomes({
          decisions: [],
          commitments: [{ who: "Ricardo", what: "Mapa en cajas grises", when: "antes del build" }],
          questions: ["El repo va en GitHub con LFS", "¿Quién empaqueta?"],
          risks: ["Unreal no corre en la Mac"],
        }),
      }),
      meeting({ id: "vieja", title: "Sin análisis", fecha: "2026-11-13T12:00:00.000Z" }),
    ],
    owner,
  );
  assert.deepEqual(
    d.meetings.map((m) => m.id),
    ["vieja", "manana", "tarde"],
  );
  assert.equal(d.totalMinutes, 30);
  assert.equal(d.unanalyzed, 1);
  assert.equal(d.decisions.length, 1);
  assert.equal(d.decisions[0].meetingId, "tarde");
  assert.deepEqual(
    d.questions.map((q) => q.text),
    ["¿Quién empaqueta?"],
  );
  assert.equal(d.commitments[0].who, "Rulo");
  assert.equal(d.commitments[1].items[0].when, "antes del build");
  // Solo lo que nadie decidió todavía (el que ya está en Linear no se repite).
  assert.deepEqual(
    d.undecided.map((a) => a.title),
    ["Escribir el manual"],
  );
  const md = digestMarkdown(d, { title: "Juntas de hoy", timeZone: "America/Bogota" });
  assert.match(md, /## Decisiones \(1\)/);
  assert.match(md, /\*\*Rulo \(tú\)\*\*/);
  assert.match(md, /17:00 · Cierre/);
  assert.match(md, /1 acta\(s\)/);
});

test("un rango sin juntas lo dice en vez de armar secciones vacías", () => {
  assert.match(digestMarkdown(buildDigest([])), /Sin juntas/);
});

test("el día es el de la pared del dueño, no el de UTC", () => {
  // 9-nov 7:01 p. m. en Bogotá ya es 10-nov en UTC.
  assert.equal(dayKeyOf("2026-11-10T00:01:00.000Z", "America/Bogota"), "2026-11-09");
  assert.equal(dayStart("2026-11-13", "America/Bogota").toISOString(), "2026-11-13T05:00:00.000Z");
  // Con horario de verano el desfase del día cambia y la medianoche sigue siendo la de pared.
  assert.equal(dayStart("2026-07-01", "America/New_York").toISOString(), "2026-07-01T04:00:00.000Z");
});

test("la hora de la junta sale del id de la grabación del teléfono", () => {
  assert.deepEqual(wallTimeFromRecordingId("phone-20261113-095513-073394"), {
    year: 2026,
    month: 11,
    day: 13,
    hour: 9,
    minute: 55,
    second: 13,
  });
  assert.equal(wallTimeFromRecordingId("rec-resume-1"), null);
  assert.equal(wallTimeFromRecordingId("phone-20261340-095513-x"), null);
  // Un id de hace años o un reloj adelantado no fechan el acta.
  assert.equal(recordedAtOf("phone-20190101-101010-aaaaaa"), null);
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const id = `phone-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-000000-abcdef`;
  const at = recordedAtOf(id);
  assert.ok(at && at.getHours() === 0 && at.getDate() === now.getDate());
  // startedAt del cliente manda sobre el id.
  const ms = Date.now() - 3_600_000;
  assert.equal(recordedAtOf(id, ms)?.getTime(), ms);
  assert.equal(recordedAtOf("sin-fecha", Date.now() + 86_400_000), null);
});

const project = (slug: string, estado = "activo", name = slug): ProjectStatus =>
  ({ slug, name, estado, estado_actual: "", tareas_pendientes: [] }) as ProjectStatus;

test("ubicar una grabación sin proyecto: solo a un proyecto que existe y con evidencia", () => {
  const projects = candidateProjects([
    project("viejo", "archivado"),
    project("epic-ai-megajam", "activo", "Epic AI MegaJam"),
    project("teker", "pausado"),
  ]);
  assert.deepEqual(
    projects.map((p) => p.slug),
    ["epic-ai-megajam", "teker"],
  );
  const ok = resolvePick({ slug: "Epic AI MegaJam", confidence: "alta", reason: "hablan de Unreal y Celis" }, projects);
  assert.equal(ok.slug, "epic-ai-megajam");
  assert.ok(ok.assigned);
  // Slug inventado, "ninguno", confianza baja o modelo caído → bandeja, nunca un proyecto al azar.
  for (const raw of [
    { slug: "proyecto-fantasma", confidence: "alta" },
    { slug: "ninguno", confidence: "alta" },
    { slug: "teker", confidence: "baja" },
    null,
  ]) {
    const pick = resolvePick(raw, projects);
    assert.equal(pick.slug, "sin-proyecto");
    assert.equal(pick.assigned, false);
  }
  assert.ok(isUnassigned("sin-proyecto") && isUnassigned("") && isUnassigned(undefined) && !isUnassigned("teker"));
});

test("la muestra de una junta larga lleva inicio, medio y final", () => {
  const t = `INICIO ${"a".repeat(30_000)} MEDIO ${"b".repeat(30_000)} FINAL`;
  const s = transcriptSample(t, 9_000);
  assert.ok(s.length < 9_100);
  assert.ok(s.startsWith("INICIO") && s.endsWith("FINAL") && s.includes("MEDIO"));
  assert.equal(transcriptSample("corta"), "corta");
});

test("el copiloto en vivo recibe lo decidido, lo debido y lo abierto de las actas anteriores", () => {
  assert.equal(outcomesLines(undefined), "");
  assert.equal(outcomesLines(normalizeOutcomes({ decisiones: [] })), "");
  const lines = outcomesLines(
    normalizeOutcomes({
      decisions: [{ text: "Hoy sale un ejecutable jugable" }],
      commitments: [{ who: "Ricardo", what: "Arreglar los bugs de dinosaurios", when: "antes de las 6" }],
      questions: ["¿El cierre es un juego 2D?"],
      risks: ["Rendimiento sin medir"],
    }),
  );
  assert.match(lines, /Decidido: Hoy sale un ejecutable jugable/);
  assert.match(lines, /Compromisos: Ricardo → Arreglar los bugs de dinosaurios \(antes de las 6\)/);
  assert.match(lines, /Sin resolver: ¿El cierre es un juego 2D\?/);
  // Renglones acotados: una decisión kilométrica no se come el contexto.
  const long = outcomesLines(normalizeOutcomes({ decisions: [{ text: "x".repeat(380) }] }));
  assert.ok(long.length < 200);
});
