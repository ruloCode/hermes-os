"use client";

// Empezar una junta y agregar una que ya pasó. Ninguna obliga a elegir
// proyecto: se propone uno (calendario → agente abierto) y se puede cambiar.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { UNASSIGNED_PROJECT } from "@hermes/shared";
import { LiveSetupCard } from "@/components/live/LiveSetupCard";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/frentes/Icon";
import { useHermesData } from "@/hooks/useHermesData";
import { hora } from "@/lib/fechas";
import { getNextMeetingPrep } from "@/lib/meeting-prep-api";
import { useFrentes } from "@/state/FrentesProvider";
import { useJuntas } from "@/state/JuntasProvider";
import { useLiveMeeting } from "@/state/LiveMeetingProvider";
import { useWorkspace } from "@/state/WorkspaceContext";

export function JuntaDialogs() {
  const j = useJuntas();
  if (j.dialogo?.kind === "empezar") return <Empezar delAgente={j.dialogo.delAgente} />;
  if (j.dialogo?.kind === "agregar") return <Agregar inicial={j.dialogo.texto} />;
  return null;
}

function Dialogo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  const { cerrar } = useJuntas();
  const ref = useRef<HTMLDialogElement>(null);
  // <dialog> nativo: foco atrapado, Esc y vuelta del foco sin librerías.
  // En layout: el close() debe correr antes de quitarlo del DOM, o el foco no vuelve.
  useLayoutEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={titulo}
      onCancel={(e) => {
        e.preventDefault();
        cerrar();
      }}
      onMouseDown={(e) => e.target === ref.current && cerrar()}
      className="m-auto w-[min(640px,calc(100vw-24px))] rounded-xl border border-line bg-panel p-0 text-text shadow-[var(--shadow-pop)] backdrop:bg-black/50"
    >
      <div className="flex max-h-[86dvh] flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between pr-3 pl-6">
          <h2 className="text-lg font-semibold">{titulo}</h2>
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="grid h-11 w-11 cursor-pointer place-items-center rounded-sm text-text-dim hover:bg-hover hover:text-text">
            <Icon name="cerrar" />
          </button>
        </header>
        <div className="min-h-0 overflow-y-auto px-6 pb-6">{children}</div>
      </div>
    </dialog>
  );
}

const CAMPO = "h-11 w-full rounded-sm border border-line-2 bg-bg px-3 text-sm text-text outline-none placeholder:text-text-faint focus:border-line-3";

function Proyecto({ value, onChange, ubicar }: { value: string; onChange: (v: string) => void; ubicar: boolean }) {
  const { list } = useFrentes();
  const { projects } = useHermesData();
  // Los activos que no son de ningún agente también se pueden elegir (y el
  // propuesto por el calendario SIEMPRE está: si no, el campo mostraría otro).
  const propios = new Set(list.flatMap((f) => f.proyectos.map((p) => p.slug)));
  const otros = projects.filter((p) => !propios.has(p.slug) && (p.estado === "activo" || p.slug === value));
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm text-text-dim">Proyecto</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`${CAMPO} cursor-pointer`}>
        {ubicar && <option value={UNASSIGNED_PROJECT}>Que Hermes lo decida por lo que se habló</option>}
        {list
          .filter((f) => f.proyectos.length)
          .map((f) => (
            <optgroup key={f.id} label={f.nombre}>
              {f.proyectos.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          ))}
        {otros.length > 0 && (
          <optgroup label="Otros">
            {otros.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.name ?? p.slug}
              </option>
            ))}
          </optgroup>
        )}
        {value && value !== UNASSIGNED_PROJECT && !propios.has(value) && !otros.some((p) => p.slug === value) && <option value={value}>{value}</option>}
      </select>
    </label>
  );
}

const primero = (f: ReturnType<typeof useFrentes>) => f.active?.proyectos[0]?.slug ?? f.list.find((x) => x.proyectos.length)?.proyectos[0]?.slug ?? "";

function Empezar({ delAgente }: { delAgente: boolean }) {
  const { cerrar } = useJuntas();
  const f = useFrentes();
  const ws = useWorkspace();
  const live = useLiveMeeting();
  // Empezada desde un agente con proyectos, la junta es suya.
  const suyos = delAgente ? (f.active?.proyectos ?? []) : [];
  const [project, setProject] = useState(() => primero(f));
  const [title, setTitle] = useState("");
  const [nota, setNota] = useState<string | null>(null);
  const tocado = useRef(false);

  // Si el calendario tiene una junta cerca, se propone ESA. Si falla, se dice.
  useEffect(() => {
    let alive = true;
    void getNextMeetingPrep().then((r) => {
      if (!alive) return;
      if (!r.ok) return setNota("El calendario no responde. La junta empieza igual.");
      if (!r.event || !r.project) return;
      const min = (Date.parse(r.event.startsAt) - Date.now()) / 60_000;
      if (min > 90 || min < -60 || tocado.current) return;
      if (suyos.length && !suyos.some((p) => p.slug === r.project)) return;
      setProject(r.project);
      setTitle(r.event.title);
      setNota(`En tu calendario: ${r.event.title}, ${hora(r.event.startsAt)}`);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { projects } = useHermesData();
  const name = projects.find((p) => p.slug === project)?.name ?? project;
  return (
    <Dialogo titulo={suyos.length ? `Empezar junta de ${f.active?.nombre}` : "Empezar junta"}>
      <div className="space-y-4">
        {nota && <p className="text-sm text-text-dim">{nota}</p>}
        {suyos.length !== 1 && (
          <Proyecto
            value={project}
            ubicar={false}
            onChange={(v) => {
              tocado.current = true;
              setProject(v);
            }}
          />
        )}
        <label className="block">
          <span className="mb-1.5 block text-sm text-text-dim">Título, si quieres ponerle uno</span>
          <input
            value={title}
            onChange={(e) => {
              tocado.current = true;
              setTitle(e.target.value);
            }}
            className={CAMPO}
          />
        </label>
        <LiveSetupCard
          project={project}
          projectLabel={name}
          disabled={!project || live.active}
          disabledTitle={live.active ? "Ya hay una junta en vivo" : "Elige un proyecto"}
          onStart={(opts) => {
            cerrar();
            ws.showPanel("reuniones");
            void live.start({ project, title: title.trim() || undefined, ...opts });
          }}
        />
      </div>
    </Dialogo>
  );
}

function Agregar({ inicial }: { inicial: string }) {
  const { cerrar, subir } = useJuntas();
  const f = useFrentes();
  // Pegada en la conversación de un agente con un solo proyecto, es de ese.
  const [project, setProject] = useState(() => (f.active?.proyectos.length === 1 ? f.active.proyectos[0].slug : UNASSIGNED_PROJECT));
  const [texto, setTexto] = useState(inicial);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const elegir = async (x: File | undefined) => {
    if (!x) return;
    setError(null);
    if (/\.(txt|md|vtt|srt)$/i.test(x.name)) {
      setTexto(await x.text());
      setArchivo(null);
    } else setArchivo(x);
  };
  const enviar = async () => {
    const transcript = limpiarTranscripcion(texto);
    if (!archivo && !transcript) return;
    setSubiendo(true);
    setError(null);
    try {
      await subir({ project, title: title.trim() || undefined, ...(archivo ? { audioBlob: archivo, filename: archivo.name, source: "upload" as const } : { transcript, source: "paste" as const }) });
      cerrar();
    } catch {
      setError("No se pudo enviar. El texto sigue aquí: inténtalo de nuevo.");
      setSubiendo(false);
    }
  };

  return (
    <Dialogo titulo="Agregar una junta">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void enviar();
        }}
      >
        {archivo ? (
          <div className="flex h-14 items-center gap-3 rounded-sm border border-line px-3 text-sm">
            <Icon name="onda" />
            <span className="min-w-0 flex-1 truncate">{archivo.name}</span>
            <Button variant="ghost" onClick={() => setArchivo(null)}>
              Quitar
            </Button>
          </div>
        ) : (
          <label className="block">
            <span className="mb-1.5 block text-sm text-text-dim">Transcripción</span>
            <textarea
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              rows={9}
              placeholder="Pega aquí lo que se dijo"
              className="w-full resize-y rounded-sm border border-line-2 bg-bg px-3 py-2.5 text-sm leading-relaxed text-text outline-none placeholder:text-text-faint focus:border-line-3"
            />
          </label>
        )}
        <input ref={file} type="file" accept="audio/*,video/mp4,.txt,.md,.vtt,.srt" className="hidden" onChange={(e) => void elegir(e.target.files?.[0])} />
        <Button size="md" onClick={() => file.current?.click()}>
          Elegir un audio o un archivo de texto
        </Button>
        <Proyecto value={project} onChange={setProject} ubicar />
        <label className="block">
          <span className="mb-1.5 block text-sm text-text-dim">Título, si quieres ponerle uno</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={CAMPO} />
        </label>
        {error && <p role="alert" className="text-sm text-red">{error}</p>}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={subiendo || (!archivo && !texto.trim())}
            className="h-11 cursor-pointer rounded-sm bg-accent-solid px-5 text-sm font-medium text-on-accent disabled:cursor-not-allowed disabled:bg-selected disabled:text-text-faint"
          >
            {subiendo ? "Enviando…" : "Sacar el acta"}
          </button>
        </div>
      </form>
    </Dialogo>
  );
}

/** Quita cabecera WEBVTT, números de cue y marcas de tiempo de .srt/.vtt. */
function limpiarTranscripcion(raw: string): string {
  return raw
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "WEBVTT" && !/^\d{1,2}:\d{2}(:\d{2})?[.,]?\d*\s*-->/.test(l.trim()) && !/^\d+$/.test(l.trim()))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
