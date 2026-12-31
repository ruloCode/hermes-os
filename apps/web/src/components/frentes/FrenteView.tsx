"use client";

// La conversación con un agente: lo hablado, las juntas que llegaron y lo que
// necesita una decisión, en orden. La ficha y las specs ocupan este mismo lugar.

import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { Adjunto, FrenteCard, FrenteMessage, FrenteResumen, FrenteSpec } from "@hermes/shared";
import { Copiar } from "@/components/Copiar";
import { Markdown } from "@/components/Markdown";
import { EnProceso } from "@/components/juntas/JuntasView";
import { dia, hace, hora, plural } from "@/lib/fechas";
import { cerrarCandado } from "@/lib/candado-api";
import { deshacerNota, sacarSpecs } from "@/lib/frentes-api";
import { useFrentes } from "@/state/FrentesProvider";
import { useJuntas } from "@/state/JuntasProvider";
import { useWorkspace } from "@/state/WorkspaceContext";
import { Creadas, Creando, Enviados } from "./Adjuntos";
import { AgentAvatar } from "./AgentAvatar";
import { Candado } from "./Candado";
import { Compositor } from "./Compositor";
import { FichaView } from "./FichaView";
import { Icon } from "./Icon";
import { Pendientes } from "./Pendientes";
import { Permisos } from "./Permisos";
import { Proceso } from "./Proceso";
import { ESTADO, SpecsView } from "./SpecsView";

export function FrenteView() {
  const f = useFrentes();
  const ws = useWorkspace();
  const activo = f.active;

  // Un texto que llega por voz o ⌘K queda como borrador del agente abierto.
  const { consoleDraft, setConsoleDraft } = ws;
  const { setBorrador } = f;
  const id = activo?.id;
  useEffect(() => {
    if (!consoleDraft || !id) return;
    setBorrador(id, consoleDraft);
    setConsoleDraft(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consoleDraft, id]);

  // Soltar archivos vale en toda la conversación. dragenter/leave saltan en cada hijo: se cuentan.
  const [encima, setEncima] = useState(false);
  const dentro = useRef(0);
  const conArchivos = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

  if (!activo) return null;
  if (f.bloqueado) return <Candado key={activo.id} frente={activo} />;
  if (f.panel.view === "ficha") return <FichaView key={activo.id} frente={activo} />;
  if (f.panel.view === "specs") return <SpecsView key={activo.id} frente={activo} />;
  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onDragEnter={(e) => {
        if (!conArchivos(e)) return;
        dentro.current += 1;
        setEncima(true);
      }}
      onDragLeave={(e) => {
        if (!conArchivos(e)) return;
        dentro.current -= 1;
        if (dentro.current <= 0) setEncima(false);
      }}
      onDragOver={(e) => conArchivos(e) && e.preventDefault()}
      onDrop={(e) => {
        if (!conArchivos(e)) return;
        e.preventDefault();
        dentro.current = 0;
        setEncima(false);
        f.adjuntar(activo.id, [...e.dataTransfer.files]);
      }}
    >
      {encima && (
        <div className="pointer-events-none absolute inset-0 z-20 -mx-3 my-2 grid place-items-center rounded-xl border-2 border-dashed border-accent bg-bg/85">
          <p className="text-lg font-semibold text-text">Suelta para enviárselo a {activo.nombre}</p>
        </div>
      )}
      <header className="-mx-6 flex h-16 shrink-0 items-center gap-3 border-b border-line px-6 max-[599px]:-mx-4 max-[599px]:px-4">
        <h1 className="shrink-0 text-lg font-semibold text-text">{activo.nombre}</h1>
        <EstadoRepos f={activo} />
        <span className="flex-1" />
        {f.specs.some((s) => s.estado !== "descartada") && (
          <button
            type="button"
            onClick={() => f.setPanel({ view: "specs" })}
            className="h-9 shrink-0 cursor-pointer rounded-sm px-3 text-sm text-text-dim transition-colors hover:bg-hover hover:text-text"
          >
            Specs{activo.porRevisar > 0 && <span className="text-text"> ({activo.porRevisar} por revisar)</span>}
          </button>
        )}
        {activo.candado && (
          <button type="button" onClick={cerrarCandado} className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm px-3 text-sm text-text-dim transition-colors hover:bg-hover hover:text-text">
            <Icon name="candado" size={16} />
            Bloquear
          </button>
        )}
        <button
          type="button"
          onClick={() => f.setPanel({ view: "ficha" })}
          className="-mr-3 h-9 shrink-0 cursor-pointer rounded-sm px-3 text-sm text-text-dim transition-colors hover:bg-hover hover:text-text"
        >
          Ficha<span className="max-[599px]:sr-only"> del agente</span>
        </button>
      </header>
      {activo.pendientes && <Pendientes key={`p-${activo.id}`} frente={activo} />}
      <Hilo key={activo.id} activo={activo} />
      <Pie />
    </div>
  );
}

function Pie() {
  const j = useJuntas();
  return (
    <div className="mx-auto w-full max-w-[760px] shrink-0 pt-3">
      <EnProceso />
      <div className="mt-2">
        <Compositor onTranscripcion={j.agregar} />
      </div>
    </div>
  );
}

function EstadoRepos({ f }: { f: FrenteResumen }) {
  const { total, fallan, fetchedAt, actualizando } = f.repos;
  if (!total) return null;
  const texto = actualizando
    ? "Actualizando repos…"
    : fallan
      ? `${plural(fallan, "repo no se pudo", "repos no se pudieron")} actualizar`
      : fetchedAt
        ? `${plural(total, "repo al día", "repos al día")}, ${hace(fetchedAt)}`
        : "Repos sin actualizar todavía";
  return (
    <span className="flex min-w-0 items-center gap-2 text-sm text-text-dim">
      <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${actualizando ? "pulse-dot bg-cyan" : fallan ? "bg-amber" : fetchedAt ? "bg-green" : "bg-text-faint"}`} />
      <span className="truncate">{texto}</span>
    </span>
  );
}

function Hilo({ activo }: { activo: FrenteResumen }) {
  const f = useFrentes();
  const box = useRef<HTMLDivElement>(null);
  const abajo = useRef(true);
  const antes = useRef(0);
  const { messages, turno } = f;
  const project = activo.proyectos[0]?.slug;

  // Sigue el final solo si ya estabas ahí: leer arriba no te devuelve de un salto.
  const [lejos, setLejos] = useState(false);
  const alFinal = () => {
    const el = box.current;
    if (!el) return;
    abajo.current = true;
    el.scrollTop = el.scrollHeight;
  };
  useEffect(() => {
    if (abajo.current) alFinal();
  }, [messages, turno]);
  // Lo que acabas de enviar siempre se ve.
  const turnoId = turno?.id;
  useEffect(() => {
    if (turnoId) alFinal();
  }, [turnoId]);
  // Una imagen termina de cargar o el compositor crece al dictar: el final de la conversación sigue a la vista.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (abajo.current) el.scrollTop = el.scrollHeight;
      setLejos(el.scrollHeight - el.scrollTop - el.clientHeight > 240);
    });
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, []);

  const grupos = useMemo(() => {
    const out: { d: string; items: FrenteMessage[] }[] = [];
    for (const m of messages ?? []) {
      const d = dia(m.ts);
      if (out[out.length - 1]?.d === d) out[out.length - 1].items.push(m);
      else out.push({ d, items: [m] });
    }
    return out;
  }, [messages]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
    <div
      ref={box}
      onScroll={(e) => {
        const el = e.currentTarget;
        // Solo subir suelta el final: si el contenido creció entre medio, sigue pegado.
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) abajo.current = true;
        else if (el.scrollTop < antes.current) abajo.current = false;
        antes.current = el.scrollTop;
        setLejos(el.scrollHeight - el.scrollTop - el.clientHeight > 240);
      }}
      className="-mx-6 min-h-0 flex-1 overflow-y-auto px-6 max-[599px]:-mx-4 max-[599px]:px-4"
    >
      <div className="mx-auto flex min-h-full w-full max-w-[760px] flex-col justify-end gap-6 pt-6 pb-4">
        {messages === null && !turno && (
          <div role="status" aria-label="Cargando la conversación" className="flex flex-col gap-3">
            <div className="skeleton h-4 w-2/3" />
            <div className="skeleton h-4 w-1/2" />
          </div>
        )}
        {messages?.length === 0 && !turno && <Vacio activo={activo} />}
        {grupos.map((g) => (
          <section key={g.d} aria-label={g.d} className="flex flex-col gap-6">
            <h2 className="text-center text-sm font-normal text-text-dim">{g.d}</h2>
            {g.items.map((m) => (
              <Mensaje key={m.id} m={m} project={project} frente={activo.id} />
            ))}
          </section>
        ))}
        {turno && (
          <>
            <Mio text={turno.texto} adjuntos={turno.adjuntos} frente={activo.id} />
            <div className="flex flex-col gap-3">
              <Proceso key={turno.id} pasos={turno.proceso} vivo={!turno.error} respondio={!!turno.respuesta} desde={turno.ts} project={project} />
              {turno.imagenes.length > 0 && <Creadas frente={activo.id} lista={turno.imagenes} />}
              {turno.creando && <Creando que={turno.creando} />}
              {turno.respuesta && <Suyo text={turno.respuesta} project={project} />}
              <Permisos frente={activo.id} activo={!turno.error} />
              {turno.error && (
                <p role="alert" className="flex flex-wrap items-center gap-3 text-sm text-text">
                  <span aria-hidden className="h-2 w-2 rounded-full bg-red" />
                  No llegó la respuesta. {turno.error}
                  <button type="button" onClick={f.reintentar} className="h-9 cursor-pointer rounded-sm border border-line px-3 font-medium hover:bg-hover">
                    Volver a intentar
                  </button>
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </div>
      {lejos && (
        <button
          type="button"
          onClick={alFinal}
          aria-label="Ir al final"
          title="Ir al final"
          className="absolute bottom-3 left-1/2 grid h-10 w-10 -translate-x-1/2 cursor-pointer place-items-center rounded-full border border-line-2 bg-panel text-text shadow-md transition-colors hover:bg-panel-2"
        >
          <Icon name="alfinal" size={18} />
          {turno && !turno.error && <span aria-hidden className="pulse-dot absolute top-0 right-0 h-2.5 w-2.5 rounded-full bg-accent-solid" />}
        </button>
      )}
    </div>
  );
}

function Vacio({ activo }: { activo: FrenteResumen }) {
  return (
    <div className="my-auto flex flex-col items-center gap-4 py-10 text-center">
      <AgentAvatar kind={activo.avatar} size={64} />
      <p className="text-lg font-semibold text-text">{activo.nombre}</p>
      <p className="max-w-[46ch] text-sm leading-relaxed text-text-dim">
        {activo.proyectos.length
          ? `Conoce ${activo.proyectos.length === 1 ? activo.proyectos[0].name : plural(activo.proyectos.length, "proyecto", "proyectos")}: sus notas, sus juntas y sus repos. Pregúntale en qué quedaron o díctale lo que necesitas.`
          : activo.candado
            ? "Pregúntale qué pagar ahora, cuánto puedes gastar o cómo va el plan. Cuéntale lo que ya pagaste y lo anota."
            : activo.pendientes
            ? "Pásale tus papeles o cuéntale qué pasó. Lo que te quede por hacer aparece arriba, a la vista."
            : "Para todo lo que no es de un agente en particular. Escríbele o díctale lo que necesitas."}
      </p>
    </div>
  );
}

const Mio = ({ text, adjuntos, frente }: { text: string; adjuntos?: Adjunto[]; frente: string }) => (
  <div className="flex flex-col gap-2">
    {!!adjuntos?.length && <Enviados frente={frente} lista={adjuntos} />}
    {text && <p className="ml-auto max-w-[85%] rounded-xl bg-panel-2 px-4 py-3 text-md leading-relaxed whitespace-pre-wrap text-text [overflow-wrap:anywhere]">{text}</p>}
  </div>
);

const Suyo = ({ text, project }: { text: string; project?: string }) => (
  <div className="text-md leading-relaxed text-text [overflow-wrap:anywhere] [&_li]:text-md [&_li]:leading-relaxed [&_p]:text-md [&_p]:leading-relaxed">
    <Markdown source={text} project={project} />
  </div>
);

/** Los guardados no cambian: sin memo, cada letra que llega volvería a dibujar toda la conversación. */
const Mensaje = memo(function Mensaje({ m, project, frente }: { m: FrenteMessage; project?: string; frente: string }) {
  if (m.role === "user") {
    return (
      <div className="group flex flex-col">
        <Mio text={m.content} adjuntos={m.adjuntos} frente={frente} />
        <Acciones m={m} mio frente={frente} />
      </div>
    );
  }
  if (m.card?.kind === "junta") return <Junta c={m.card} />;
  if (m.card?.kind === "specs") return <Specs text={m.content} c={m.card} project={project} />;
  return (
    <div className="group flex flex-col">
      <div className="flex flex-col gap-3">
        {!!m.proceso?.length && <Proceso pasos={m.proceso} segundos={m.segundos} project={project} />}
        {!!m.adjuntos?.length && <Creadas frente={frente} lista={m.adjuntos} />}
        {m.content && <Suyo text={m.content} project={project} />}
        {m.detenido && <p className="text-sm text-text-dim">Detuviste esta respuesta.</p>}
      </div>
      <Acciones m={m} frente={frente} />
    </div>
  );
});

/** Copiar, corregir y la hora. Con mouse aparecen al pasar; en pantalla táctil están siempre. */
function Acciones({ m, mio = false, frente }: { m: FrenteMessage; mio?: boolean; frente: string }) {
  const f = useFrentes();
  if (!m.content) return null;
  return (
    <div className={`-mb-3 flex h-9 items-center gap-0.5 text-text-dim transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0 ${mio ? "justify-end" : "-ml-2"}`}>
      {mio && <span className="mr-1 text-xs">{hora(m.ts)}</span>}
      <Copiar texto={m.content} etiqueta="Copiar" />
      {mio && (
        <button
          type="button"
          onClick={() => {
            f.setBorrador(frente, m.content);
            document.querySelector<HTMLTextAreaElement>("textarea[data-compositor]")?.focus();
          }}
          aria-label="Corregir y volver a enviar"
          title="Corregir y volver a enviar"
          className="grid h-8 w-8 cursor-pointer place-items-center rounded-sm transition-colors hover:bg-hover hover:text-text"
        >
          <Icon name="lapiz" size={16} />
        </button>
      )}
      {!mio && <span className="ml-1 text-xs">{hora(m.ts)}</span>}
    </div>
  );
}

function Junta({ c }: { c: Extract<FrenteCard, { kind: "junta" }> }) {
  const j = useJuntas();
  const f = useFrentes();
  const [pedido, setPedido] = useState<"nada" | "pidiendo" | "pedido" | "error">("nada");
  const escribiendo = f.active?.escribiendo === c.meetingId;
  const hecha = f.juntasHechas.includes(c.meetingId);
  const ofrecer = !!f.active?.repos.total && !hecha && pedido !== "pedido";
  const sacar = async () => {
    if (!f.active) return;
    setPedido("pidiendo");
    try {
      setPedido((await sacarSpecs(f.active.id, c.project, c.meetingId)).ok ? "pedido" : "error");
      f.refresh();
    } catch {
      setPedido("error");
    }
  };
  const resto = [
    c.decisiones ? plural(c.decisiones, "decisión", "decisiones") : null,
    c.deOtros ? plural(c.deOtros, "compromiso de otros", "compromisos de otros") : null,
  ].filter(Boolean);
  return (
    <article className="rounded-xl border border-line-2 bg-panel p-4">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-panel-2 text-text-dim">
          <Icon name="onda" size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-md font-semibold text-text">{c.title}</h3>
          <p className="text-sm text-text-dim">
            {hora(c.fecha)}
            {c.duracionMin ? `, ${Math.round(c.duracionMin)} min` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => j.abrir({ project: c.project, id: c.meetingId })}
          className="h-9 shrink-0 cursor-pointer rounded-sm border border-line-2 px-3 text-sm font-medium text-text transition-colors hover:bg-hover"
        >
          Leer el acta
        </button>
      </div>
      {c.mios.length > 0 && (
        <div className="mt-4">
          <p className="text-sm text-text-dim">Quedaste en</p>
          <ul className="mt-1.5 flex flex-col gap-1.5">
            {c.mios.map((x, i) => (
              <li key={i} className="flex gap-2.5 text-md leading-relaxed text-text">
                <span aria-hidden className="mt-[11px] h-1 w-1 shrink-0 rounded-full bg-text-dim" />
                <span>
                  {x.what.replace(/[.,;]\s*$/, "")}
                  {x.when && <span className="text-text-dim">, {x.when}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {resto.length > 0 && <p className="mt-3 text-sm text-text-dim">{resto.join(" y ")} en el acta.</p>}
      {(escribiendo || (hecha && !f.specs.some((s) => s.origen.meetingId === c.meetingId) && pedido === "pedido")) && (
        <p role="status" className="mt-3 flex items-center gap-2 text-sm text-text-dim">
          <span aria-hidden className="pulse-dot h-2 w-2 rounded-full bg-cyan" />
          Comparando con los repos y escribiendo las specs. Tarda unos minutos.
        </p>
      )}
      {ofrecer && !escribiendo && (
        <div className="mt-3 flex items-center gap-3">
          <button
            type="button"
            disabled={pedido === "pidiendo"}
            onClick={() => void sacar()}
            className="-ml-3 h-9 cursor-pointer rounded-sm px-3 text-sm font-medium text-accent transition-colors hover:bg-hover disabled:opacity-60"
          >
            Sacar las specs de esta junta
          </button>
          {pedido === "error" && <span className="text-sm text-red">No se pudo pedir.</span>}
        </div>
      )}
    </article>
  );
}

function Specs({ text, c, project }: { text: string; c: Extract<FrenteCard, { kind: "specs" }>; project?: string }) {
  const f = useFrentes();
  const [nota, setNota] = useState<string | null>(null);
  const lista = c.ids.map((id) => f.specs.find((s) => s.id === id)).filter((s): s is FrenteSpec => !!s);
  return (
    <div className="flex flex-col gap-3">
      <Suyo text={text} project={project} />
      {lista.length > 0 && (
        <ul className="overflow-hidden rounded-xl border border-line-2 bg-panel">
          {lista.map((s) => (
            <li key={s.id} className="border-t border-line first:border-t-0">
              <button
                type="button"
                onClick={() => f.setPanel({ view: "specs", id: s.id })}
                className="flex min-h-[60px] w-full cursor-pointer items-center gap-4 px-4 py-2.5 text-left transition-colors hover:bg-hover"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-md text-text">{s.titulo}</span>
                  <span className="block truncate text-sm text-text-dim">
                    {s.tipo === "nueva" ? "Spec nueva" : "Amplía una"} en {s.repo}
                  </span>
                </span>
                <span className={`shrink-0 text-sm ${s.estado === "pendiente" ? "text-text" : "text-text-dim"}`}>{ESTADO[s.estado]}</span>
                <Icon name="sigue" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {c.undoId && f.active && (
        <p className="flex items-center gap-2 text-sm text-text-dim">
          {nota ?? "La nota del proyecto quedó al día."}
          {!nota && (
            <button
              type="button"
              onClick={() => void deshacerNota(f.active!.id, c.undoId!).then((r) => setNota(r.ok ? "Deshice el cambio en la nota." : (r.error ?? "No se pudo deshacer.")), () => setNota("No se pudo deshacer."))}
              className="h-9 cursor-pointer rounded-sm px-2 text-accent hover:bg-hover"
            >
              Deshacer
            </button>
          )}
        </p>
      )}
    </div>
  );
}
