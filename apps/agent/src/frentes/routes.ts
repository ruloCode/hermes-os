/** Rutas de los frentes: barra, conversación, ficha, specs, dictado y juntas. */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import type { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { frenteOfProject, nombreDeModelo, type Frente, type FrenteFicha, type FrenteResumen } from "@hermes/shared";
import { readProjects } from "../vault/projects.js";
import { chatModelChoices, modelIdFor } from "../agent/models.js";
import { ADJUNTO_MAX, AdjuntoInvalido, guardarAdjunto, quitarAdjunto, rutaAdjunto, tramo } from "./adjuntos.js";
import { frenteMessages, lastOf, recentMeetings } from "./conversation.js";
import { finishDictation } from "./dictation.js";
import { aprobar, descartar, pedirCambio, subir } from "./decidir.js";
import { escribiendoEn, juntasConSpecs, specsDeJunta } from "./junta-specs.js";
import { deshacerEstado } from "./nota.js";
import { tapado } from "./candado.js";
import { resumenPendientes } from "./pendientes.js";
import { changeDocs, frenteChanges } from "./openspec.js";
import { STALE_MS, isSyncing, repoStates, syncFrente } from "./repos.js";
import { getSpec, listSpecs } from "./specs.js";
import { editVocabulary, getFrente, loadFrentes, ownerNamesFor, vocabularyOf } from "./store.js";

async function resumen(f: Frente, cerrado: boolean): Promise<FrenteResumen> {
  const [repos, ultimo, specs, projects, pendientes] = await Promise.all([repoStates(f.id), lastOf(f), listSpecs(f.id), readProjects(), resumenPendientes(f)]);
  const times = repos.map((r) => r.fetchedAt).filter((t): t is string => !!t).sort();
  return {
    id: f.id,
    nombre: f.nombre,
    avatar: f.avatar,
    proyectos: f.proyectos.map((slug) => ({ slug, name: projects.find((p) => p.slug.toLowerCase() === slug.toLowerCase())?.name ?? slug })),
    ultimo: cerrado ? null : ultimo,
    porRevisar: specs.filter((s) => s.estado === "pendiente").length,
    // La hora que se muestra es la del repo MÁS viejo: «al día» vale para todos.
    repos: { total: repos.length, alDia: repos.filter((r) => r.ok).length, fallan: repos.filter((r) => !r.ok).length, fetchedAt: times[0] ?? null, actualizando: isSyncing(f.id) },
    escribiendo: escribiendoEn(f.id),
    ...(pendientes ? { pendientes: cerrado ? { ...pendientes, sigue: null } : pendientes } : {}),
    ...(f.candado ? { candado: cerrado ? ("cerrado" as const) : ("abierto" as const) } : {}),
  };
}

export function mountFrentesRoutes(app: Hono): void {
  app.get("/frentes", async (c) => c.json(await Promise.all(loadFrentes().map((f) => resumen(f, tapado(c, f))))));

  // Juntas de todos los frentes. Va antes de /frentes/:id.
  app.get("/frentes/juntas", async (c) => {
    const frentes = loadFrentes();
    const specs = new Map(await Promise.all(frentes.map(async (f) => [f.id, await listSpecs(f.id)] as const)));
    return c.json(
      (await recentMeetings(c.req.query("fresh") === "1")).map((m) => {
        const frente = frenteOfProject(frentes, m.project_slug).id;
        const mine = (specs.get(frente) ?? []).filter((s) => s.origen.meetingId === m.id && s.estado !== "descartada");
        return { ...m, frente, specs: { total: mine.length, porRevisar: mine.filter((s) => s.estado === "pendiente").length } };
      }),
    );
  });

  // Los modelos que se pueden elegir para conversar, y cuál corre si no se elige.
  app.get("/frentes/modelos", (c) => c.json({ auto: nombreDeModelo(modelIdFor("chat")), opciones: chatModelChoices() }));

  app.get("/frentes/:id", async (c) => {
    const f = getFrente(c.req.param("id"));
    if (!f) return c.json({ error: "Ese agente no existe" }, 404);
    const estadoRepos = await repoStates(f.id);
    const [cambios, vocab] = await Promise.all([frenteChanges(f.id, estadoRepos), vocabularyOf(f)]);
    const ficha: FrenteFicha = { ...f, nombresDueno: ownerNamesFor(f.proyectos[0]), estadoRepos, cambios, vocabulario: vocab.terms.map((t) => t.term) };
    return c.json(ficha);
  });

  app.get("/frentes/:id/messages", async (c) => {
    const f = getFrente(c.req.param("id"));
    if (!f) return c.json({ error: "Ese agente no existe" }, 404);
    // Abrir la conversación trae lo último, sin hacer esperar a quien la lee.
    void syncFrente(f, { staleMs: STALE_MS }).catch(() => undefined);
    return c.json(await frenteMessages(f));
  });

  // ── Specs ────────────────────────────────────────────────────────────
  app.get("/frentes/:id/specs", async (c) => {
    const f = getFrente(c.req.param("id"));
    if (!f) return c.json({ error: "Ese agente no existe" }, 404);
    const [specs, juntas] = await Promise.all([listSpecs(f.id), juntasConSpecs(f.id)]);
    return c.json({ specs: specs.sort((a, b) => b.creada.localeCompare(a.creada)), juntas: [...juntas] });
  });

  app.get("/frentes/:id/specs/:sid", async (c) => {
    const f = getFrente(c.req.param("id"));
    const spec = f && (await getSpec(f.id, c.req.param("sid")));
    const repo = spec && (await repoStates(f.id)).find((r) => r.nombre === spec.repo);
    if (!spec || !repo) return c.json({ error: "Esa spec no existe" }, 404);
    return c.json({ spec, docs: await changeDocs(repo.ruta, spec.rama, spec.cambio) });
  });

  // aprobar · implementar · subir · cambiar · descartar. Nada pasa sin esta llamada.
  app.post("/frentes/:id/specs/:sid/:accion", async (c) => {
    const f = getFrente(c.req.param("id"));
    if (!f) return c.json({ ok: false, error: "Ese agente no existe" }, 404);
    const sid = c.req.param("sid");
    const accion = c.req.param("accion");
    if (accion === "aprobar" || accion === "implementar") return c.json(await aprobar(f, sid, accion === "implementar"));
    if (accion === "subir") return c.json(await subir(f, sid));
    if (accion === "descartar") return c.json(await descartar(f, sid));
    if (accion === "cambiar") {
      const b = (await c.req.json().catch(() => ({}))) as { texto?: unknown };
      const texto = typeof b.texto === "string" ? b.texto.trim().slice(0, 8000) : "";
      return texto ? c.json(await pedirCambio(f, sid, texto)) : c.json({ ok: false, error: "Di qué hay que cambiar." }, 400);
    }
    return c.json({ ok: false, error: "Acción desconocida" }, 404);
  });

  app.post("/frentes/:id/juntas/:project/:mid/specs", async (c) => {
    const f = getFrente(c.req.param("id"));
    const project = c.req.param("project");
    if (!f || frenteOfProject(loadFrentes(), project).id !== f.id) return c.json({ ok: false, error: "Esa junta no es de este agente" }, 404);
    return c.json({ ok: true, encolada: await specsDeJunta(f, project, c.req.param("mid")) });
  });

  app.post("/frentes/:id/nota/:undo/deshacer", async (c) => c.json(await deshacerEstado(c.req.param("undo"))));

  app.post("/frentes/:id/sync", async (c) => {
    const f = getFrente(c.req.param("id"));
    if (!f) return c.json({ error: "Ese agente no existe" }, 404);
    return c.json(await syncFrente(f));
  });

  // ── Adjuntos ─────────────────────────────────────────────────────────
  app.post(
    "/frentes/:id/adjuntos",
    bodyLimit({ maxSize: ADJUNTO_MAX + 64 * 1024, onError: (c) => c.json({ ok: false, error: "Pesa más de 25 MB." }) }),
    async (c) => {
      const f = getFrente(c.req.param("id"));
      if (!f) return c.json({ ok: false, error: "Ese agente no existe" }, 404);
      const file = (await c.req.parseBody()).archivo;
      if (!(file instanceof File)) return c.json({ ok: false, error: "No llegó ningún archivo." }, 400);
      try {
        return c.json({ ok: true, adjunto: await guardarAdjunto(f.id, { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }) });
      } catch (err) {
        if (!(err instanceof AdjuntoInvalido)) console.error("[adjuntos]", err);
        return c.json({ ok: false, error: err instanceof AdjuntoInvalido ? err.message : "No se pudo guardar el archivo." });
      }
    },
  );

  app.get("/frentes/:id/adjuntos/:aid", async (c) => {
    const f = getFrente(c.req.param("id"));
    const a = f && (await rutaAdjunto(f.id, c.req.param("aid")));
    const total = a && (await stat(a.ruta).catch(() => null))?.size;
    if (!a || total === null || total === undefined) return c.json({ error: "Ese archivo no existe" }, 404);
    const headers: Record<string, string> = {
      // El tipo lo decidió Hermes al subirlo: un HTML o SVG sale como texto, nunca se ejecuta.
      "Content-Type": a.adjunto.mime === "text/plain" ? "text/plain; charset=utf-8" : a.adjunto.mime,
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `${c.req.query("descargar") ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(a.adjunto.nombre)}`,
      "Cache-Control": "private, max-age=31536000, immutable",
      "Accept-Ranges": "bytes",
    };
    // Por partes: sin esto un video no se puede adelantar y se bajaría entero.
    const rango = c.req.header("Range");
    const t = rango ? tramo(rango, total) : { desde: 0, hasta: total - 1 };
    if (!t) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
    if (rango) headers["Content-Range"] = `bytes ${t.desde}-${t.hasta}/${total}`;
    headers["Content-Length"] = String(t.hasta - t.desde + 1);
    const cuerpo = Readable.toWeb(createReadStream(a.ruta, { start: t.desde, end: t.hasta })) as ReadableStream<Uint8Array>;
    return new Response(cuerpo, { status: rango ? 206 : 200, headers });
  });

  app.delete("/frentes/:id/adjuntos/:aid", async (c) => {
    const f = getFrente(c.req.param("id"));
    return c.json({ ok: !!f && (await quitarAdjunto(f.id, c.req.param("aid"))) });
  });

  app.post("/frentes/:id/dictate", bodyLimit({ maxSize: 40 * 1024 * 1024 }), async (c) => {
    const f = getFrente(c.req.param("id"));
    if (!f) return c.json({ ok: false, error: "Ese agente no existe" }, 404);
    const body = await c.req.parseBody();
    try {
      const audio = body.audio instanceof File ? body.audio : undefined;
      return c.json({ ok: true, ...(await finishDictation(f, { audio, vivo: typeof body.vivo === "string" ? body.vivo : "" })) });
    } catch (err) {
      return c.json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/frentes/:id/vocabulario", async (c) => {
    const f = getFrente(c.req.param("id"));
    if (!f) return c.json({ error: "Ese agente no existe" }, 404);
    const b = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const d = b.devolver as { de?: unknown; a?: unknown } | undefined;
    await editVocabulary(f.id, {
      ...(typeof b.agregar === "string" ? { agregar: b.agregar } : {}),
      ...(typeof b.quitar === "string" ? { quitar: b.quitar } : {}),
      ...(d && typeof d.de === "string" && typeof d.a === "string" ? { devolver: { de: d.de, a: d.a } } : {}),
    });
    return c.json({ ok: true, vocabulario: (await vocabularyOf(f)).terms.map((t) => t.term) });
  });
}
