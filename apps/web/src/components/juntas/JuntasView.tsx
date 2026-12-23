"use client";

// Todas las juntas de todos los agentes, por día. La junta en vivo y el acta
// abierta ocupan esta misma vista.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MeetingDetail } from "@/components/MeetingDetail";
import { Icon } from "@/components/frentes/Icon";
import { LiveMeetingView } from "@/components/live/LiveMeetingView";
import { Button } from "@/components/ui/Button";
import { PanelState } from "@/components/ui/PanelState";
import { Segmented } from "@/components/ui/Segmented";
import { dia, hora, plural } from "@/lib/fechas";
import { getJuntas, type JuntaFila } from "@/lib/frentes-api";
import { searchMeetings } from "@/lib/hermes";
import { generateMeetingPrep, getNextMeetingPrep } from "@/lib/meeting-prep-api";
import { useFrentes } from "@/state/FrentesProvider";
import { useJuntas } from "@/state/JuntasProvider";
import { useLiveMeeting } from "@/state/LiveMeetingProvider";
import { useWorkspace } from "@/state/WorkspaceContext";

const PAGINA = 20;
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function JuntasView({ active }: { active: boolean }) {
  const ws = useWorkspace();
  const live = useLiveMeeting();
  const j = useJuntas();
  const f = useFrentes();
  const [filas, setFilas] = useState<JuntaFila[] | null>(null);
  const [falla, setFalla] = useState(false);
  const [q, setQ] = useState("");
  const [frente, setFrente] = useState("todas");
  const [n, setN] = useState(PAGINA);
  /** Lo que se habló y coincide con la búsqueda, aunque no esté en el título. */
  const [porTema, setPorTema] = useState<{ q: string; keys: Set<string> } | null>(null);

  const load = useCallback(async (fresh = false) => {
    try {
      setFilas(await getJuntas(fresh));
      setFalla(false);
    } catch {
      setFalla(true);
    }
  }, []);
  // Al entrar, al cerrar un acta y cuando termina de procesarse una.
  const { proceso, abierta } = j;
  useEffect(() => {
    if (!active) return;
    void load(true);
    const t = setInterval(() => document.visibilityState === "visible" && void load(), 30_000);
    return () => clearInterval(t);
  }, [active, load, proceso, abierta]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 3) return setPorTema(null);
    let alive = true;
    const t = setTimeout(() => {
      void searchMeetings(term).then((r) => alive && setPorTema({ q: term, keys: new Set(r.map((m) => `${m.project_slug}/${m.id}`)) }));
    }, 450);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q]);

  const visibles = useMemo(() => {
    const term = norm(q.trim());
    return (filas ?? []).filter(
      (m) =>
        (frente === "todas" || m.frente === frente) &&
        (!term || norm(`${m.title} ${m.project_name ?? m.project_slug}`).includes(term) || porTema?.keys.has(`${m.project_slug}/${m.id}`)),
    );
  }, [filas, frente, q, porTema]);

  if (live.phase !== "idle" && !live.isClass) return <LiveMeetingView asView foco />;
  if (abierta) {
    return (
      <MeetingDetail
        key={abierta.id}
        project={abierta.project}
        id={abierta.id}
        onBack={() => j.abrir(null)}
        onExecute={(run, task) => (task ? ws.openTaskRun(task, run) : ws.openRun(run))}
      />
    );
  }

  const dias = new Map<string, JuntaFila[]>();
  for (const m of visibles.slice(0, n)) dias.set(dia(m.fecha), [...(dias.get(dia(m.fecha)) ?? []), m]);
  const conJuntas = f.list.filter((x) => filas?.some((m) => m.frente === x.id));

  return (
    <div className="-mx-6 -mb-5 min-h-0 flex-1 overflow-y-auto px-6 max-[599px]:-mx-4 max-[599px]:px-4">
      <div className="mx-auto w-full max-w-[920px] pt-8 pb-10 max-[599px]:pt-5">
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="flex-1 text-2xl font-semibold text-text max-[599px]:text-xl">Juntas</h1>
          <label className="flex h-11 w-[280px] items-center gap-2.5 rounded-sm border border-line-2 px-3 text-text-dim focus-within:border-line-3 max-[599px]:order-last max-[599px]:w-full">
            <Icon name="buscar" size={16} />
            <input
              value={q}
              onChange={(e) => (setQ(e.target.value), setN(PAGINA))}
              aria-label="Buscar en las juntas"
              placeholder="Buscar por título o por tema"
              className="min-w-0 flex-1 bg-transparent text-sm text-text outline-none placeholder:text-text-faint"
            />
          </label>
          <button type="button" onClick={() => j.agregar()} className="h-11 cursor-pointer rounded-sm border border-line-2 px-4 text-sm font-medium text-text transition-colors hover:bg-hover">
            Agregar una junta
          </button>
        </header>

        <Proxima active={active} />
        <EnProceso />

        {conJuntas.length > 1 && (
          <div className="mt-8 overflow-x-auto">
            <Segmented
              ariaLabel="De qué agente"
              value={frente}
              onChange={(v) => (setFrente(v), setN(PAGINA))}
              options={[{ value: "todas", label: "Todas" }, ...conJuntas.map((x) => ({ value: x.id, label: x.nombre }))]}
            />
          </div>
        )}

        {filas === null ? (
          <div className="mt-6">{falla ? <PanelState kind="error" title="No se pudieron cargar las juntas" retry={() => void load()} /> : <PanelState kind="loading" />}</div>
        ) : visibles.length === 0 ? (
          <div className="mt-6">
            <PanelState kind="empty" title={q ? "Ninguna junta coincide" : "Todavía no hay juntas"} hint={q ? "Prueba con otra palabra." : "Empieza una o agrega la transcripción de una que ya pasó."} />
          </div>
        ) : (
          [...dias].map(([d, items]) => (
            <section key={d} className="mt-7">
              <h2 className="mb-1 text-sm font-medium text-text-dim">{d}</h2>
              <ul>
                {items.map((m) => (
                  <Fila key={`${m.project_slug}/${m.id}`} m={m} />
                ))}
              </ul>
            </section>
          ))
        )}
        {visibles.length > n && (
          <button type="button" onClick={() => setN(visibles.length)} className="mt-5 h-11 cursor-pointer rounded-sm px-3 text-sm text-accent hover:bg-hover">
            Ver las {visibles.length} juntas
          </button>
        )}
      </div>
    </div>
  );
}

function Fila({ m }: { m: JuntaFila }) {
  const j = useJuntas();
  const f = useFrentes();
  const dejo = [
    m.decisiones_count ? plural(m.decisiones_count, "decisión", "decisiones") : null,
    m.compromisos_count ? plural(m.compromisos_count, "compromiso", "compromisos") : m.accionables_count ? plural(m.accionables_count, "accionable", "accionables") : null,
  ].filter(Boolean);
  return (
    <li className="flex items-center gap-2 border-t border-line first:border-t-0">
      <button
        type="button"
        onClick={() => j.abrir({ project: m.project_slug, id: m.id })}
        className="-mx-3 flex min-h-[60px] min-w-0 flex-1 cursor-pointer items-center gap-4 rounded-sm px-3 py-2 text-left transition-colors hover:bg-hover"
      >
        <span className="w-[76px] shrink-0 text-sm text-text-dim tabular-nums max-[599px]:hidden">{hora(m.fecha)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-md text-text">{m.title}</span>
          <span className="block truncate text-sm text-text-dim">
            {[m.project_name ?? m.project_slug, m.duracion_min ? `${Math.round(m.duracion_min)} min` : null].filter(Boolean).join(", ")}
          </span>
        </span>
        {dejo.length > 0 && !m.specs.porRevisar && <span className="shrink-0 text-sm text-text-dim max-[767px]:hidden">{dejo.join(", ")}</span>}
      </button>
      {m.specs.porRevisar > 0 && (
        <button type="button" onClick={() => f.open(m.frente, { view: "specs" })} className="h-9 shrink-0 cursor-pointer rounded-sm px-3 text-sm font-medium text-accent hover:bg-hover">
          {plural(m.specs.porRevisar, "spec", "specs")} por revisar
        </button>
      )}
    </li>
  );
}

/** La próxima del calendario. Si el calendario falla, se dice: antes desaparecía en silencio. */
function Proxima({ active }: { active: boolean }) {
  const router = useRouter();
  const j = useJuntas();
  const [r, setR] = useState<Awaited<ReturnType<typeof getNextMeetingPrep>> | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => getNextMeetingPrep().then(setR), []);
  useEffect(() => {
    if (active) void load();
  }, [active, load]);
  if (!r) return null;
  if (!r.ok) return <p className="mt-6 text-sm text-text-dim">El calendario no responde, así que no puedo mostrar tu próxima junta.</p>;
  if (!r.event) return null;
  const { event, project, projectName, prep } = r;
  return (
    <section aria-label="Próxima junta" className="mt-6 rounded-xl border border-line-2 bg-panel p-5">
      <div className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1 basis-[260px]">
          <p className="text-sm text-text-dim">
            {dia(event.startsAt)}, {hora(event.startsAt)}
            {projectName ? `, ${projectName}` : ""}
          </p>
          <p className="mt-1 text-lg font-semibold text-text">{event.title}</p>
        </div>
        {/* La clase de inglés tiene su propia pantalla, con correcciones. */}
        {project && project !== "ingles" && !prep && (
          <button
            type="button"
            disabled={preparando}
            onClick={() => {
              setPreparando(true);
              setError(null);
              void generateMeetingPrep(project).then((g) => {
                setPreparando(false);
                if (g.ok) void load();
                else setError(g.error);
              });
            }}
            className="h-11 cursor-pointer rounded-sm border border-line-2 px-4 text-sm font-medium text-text transition-colors hover:bg-hover disabled:cursor-wait disabled:opacity-60"
          >
            {preparando ? "Preparando…" : "Prepararme"}
          </button>
        )}
        <button type="button" onClick={() => (project === "ingles" ? router.push("/ingles") : j.empezar())} className="h-11 cursor-pointer rounded-sm bg-accent-solid px-5 text-sm font-medium text-on-accent">
          {prep ? "Ver la preparación y entrar" : "Entrar"}
        </button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red">{error}</p>}
    </section>
  );
}

export function EnProceso() {
  const { proceso, limpiarProceso } = useJuntas();
  if (!proceso) return null;
  return (
    <div role="status" className="mt-4 flex items-center gap-3 rounded-md border border-line px-4 py-3 text-sm text-text">
      <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${proceso.estado === "error" ? "bg-red" : "pulse-dot bg-cyan"}`} />
      <span className="min-w-0 flex-1">{proceso.estado === "error" ? proceso.error : "Sacando el acta de la junta. Puedes seguir en otra cosa."}</span>
      {proceso.estado === "error" && (
        <Button variant="ghost" onClick={limpiarProceso}>
          Cerrar
        </Button>
      )}
    </div>
  );
}
