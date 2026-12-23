"use client";

// Revisar lo que salió de una junta: qué cambia, cuándo queda bien, qué falta y
// de dónde salió. Los documentos completos están a un clic. Nada se implementa
// sin una decisión aquí.

import { useEffect, useState } from "react";
import type { FrenteResumen, FrenteSpec, SpecEstado } from "@hermes/shared";
import { Markdown } from "@/components/Markdown";
import { hace } from "@/lib/fechas";
import { decidirSpec, getSpec, type AccionSpec, type SpecDetalle } from "@/lib/frentes-api";
import { useDictation } from "@/state/DictationProvider";
import { useFrentes } from "@/state/FrentesProvider";
import { DictadoActivo } from "./Compositor";
import { Icon } from "./Icon";

export const ESTADO: Record<SpecEstado, string> = {
  borrador: "Hay que corregirla",
  pendiente: "Por revisar",
  aprobada: "Aprobada",
  implementando: "Implementando",
  implementada: "Implementada",
  fallo: "Quedó a medias",
  descartada: "Descartada",
};
const PUNTO: Record<SpecEstado, string> = {
  borrador: "bg-amber",
  pendiente: "bg-accent-solid",
  aprobada: "bg-green",
  implementando: "bg-cyan pulse-dot",
  implementada: "bg-green",
  fallo: "bg-red",
  descartada: "bg-text-faint",
};

const orden: SpecEstado[] = ["pendiente", "borrador", "implementando", "fallo", "aprobada", "implementada"];

export function SpecsView({ frente }: { frente: FrenteResumen }) {
  const f = useFrentes();
  const lista = f.specs.filter((s) => s.estado !== "descartada").sort((a, b) => orden.indexOf(a.estado) - orden.indexOf(b.estado) || b.creada.localeCompare(a.creada));
  const pedida = f.panel.view === "specs" ? f.panel.id : undefined;
  const actual = f.specs.find((s) => s.id === pedida) ?? null;
  // En pantalla ancha siempre hay una abierta; en el celular primero va la lista.
  const visible = actual ?? lista[0] ?? null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="-mx-6 flex h-16 shrink-0 items-center gap-2 border-b border-line px-4 max-[599px]:-mx-4 max-[599px]:px-2">
        <button
          type="button"
          onClick={() => f.setPanel(actual && window.matchMedia("(max-width: 1023px)").matches ? { view: "specs" } : { view: "chat" })}
          className="flex h-11 cursor-pointer items-center gap-1.5 rounded-sm px-2 text-sm text-text-dim transition-colors hover:bg-hover hover:text-text"
        >
          <Icon name="volver" />
          Volver
        </button>
        <h1 className="truncate text-lg font-semibold text-text">Specs de {frente.nombre}</h1>
      </header>
      {!lista.length && !actual ? (
        <p className="m-auto max-w-[44ch] text-center text-md text-text-dim">No hay specs. Salen de las juntas: pídelas en la tarjeta de una.</p>
      ) : (
        <div className="-mx-6 -mb-5 flex min-h-0 flex-1 max-[599px]:-mx-4">
          <ul className={`w-[320px] shrink-0 overflow-y-auto border-r border-line p-3 max-lg:w-full max-lg:border-r-0 ${actual ? "max-lg:hidden" : ""}`}>
            {lista.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  aria-current={visible?.id === s.id ? "true" : undefined}
                  onClick={() => f.setPanel({ view: "specs", id: s.id })}
                  className={`flex w-full cursor-pointer flex-col gap-1 rounded-md p-3 text-left transition-colors ${visible?.id === s.id ? "lg:bg-selected" : "hover:bg-hover"}`}
                >
                  <span className="text-md leading-snug text-text">{s.titulo}</span>
                  <span className="flex items-center gap-2 text-sm text-text-dim">
                    <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${PUNTO[s.estado]}`} />
                    <span className="truncate">
                      {ESTADO[s.estado]}, {s.repo}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className={`min-w-0 flex-1 ${actual ? "flex" : "hidden lg:flex"}`}>{visible && <Detalle key={visible.id} frente={frente} s={visible} />}</div>
        </div>
      )}
    </div>
  );
}

const BTN = "h-11 cursor-pointer rounded-sm px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50";

function Detalle({ frente, s }: { frente: FrenteResumen; s: FrenteSpec }) {
  const f = useFrentes();
  const [docs, setDocs] = useState<SpecDetalle["docs"] | null>(null);
  const [doc, setDoc] = useState<string | null>(null);
  const [ocupada, setOcupada] = useState<AccionSpec | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cambio, setCambio] = useState<string | null>(null);
  const abierta = s.estado === "pendiente" || s.estado === "borrador";

  useEffect(() => {
    let alive = true;
    void getSpec(frente.id, s.id).then((r) => alive && setDocs(r.docs), () => alive && setDocs([]));
    return () => {
      alive = false;
    };
  }, [frente.id, s.id, s.estado, s.resumen]);

  // Con la spec a la vista, ⌥Espacio dicta sobre ELLA.
  const d = useDictation();
  const { setSpecVisible } = d;
  const enPantalla = f.panel.view === "specs";
  useEffect(() => {
    setSpecVisible(abierta && enPantalla ? s.id : null);
    return () => setSpecVisible(null);
  }, [setSpecVisible, abierta, enPantalla, s.id]);

  const decidir = async (accion: AccionSpec, texto?: string) => {
    setOcupada(accion);
    setError(null);
    try {
      const r = await decidirSpec(frente.id, s.id, accion, texto);
      if (!r.ok) setError(r.error);
      else {
        setCambio(null);
        if (accion === "descartar") f.setPanel({ view: "specs" });
      }
      f.refresh();
    } catch {
      setError("El agente no respondió. No se cambió nada.");
    }
    setOcupada(null);
  };

  const abierto = docs?.find((d) => d.nombre === doc);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-8 pt-8 pb-10 max-[599px]:px-4 max-[599px]:pt-5">
        <article className="mx-auto max-w-[720px]">
          <p className="flex items-center gap-2 text-sm text-text-dim">
            <span aria-hidden className={`h-2 w-2 rounded-full ${PUNTO[s.estado]}`} />
            {ESTADO[s.estado]}, {s.tipo === "nueva" ? "spec nueva" : "amplía una"} en {s.repo}
          </p>
          <h2 className="mt-2 text-2xl font-semibold text-text max-[599px]:text-xl">{s.titulo}</h2>
          <p className="mt-4 text-md leading-relaxed text-text">{s.resumen}</p>

          {s.falta && (
            <div className="mt-6 rounded-md border border-amber/40 bg-amber/5 p-4">
              <p className="text-sm font-medium text-text">Falta por responder</p>
              {s.falta.split(/(?<=\?)\s+(?=¿)/).map((q) => (
                <p key={q} className="mt-2 text-md leading-relaxed text-text">
                  {q}
                </p>
              ))}
            </div>
          )}
          {s.error && (
            <div className="mt-6 rounded-md border border-line-2 p-4">
              <p className="text-sm font-medium text-text">{s.estado === "borrador" ? "Todavía no cumple el formato de OpenSpec" : "Qué pasó"}</p>
              <p className="mt-1 text-sm leading-relaxed whitespace-pre-wrap text-text-dim [overflow-wrap:anywhere]">{s.error}</p>
            </div>
          )}

          {s.criterios.length > 0 && (
            <>
              <h3 className="mt-8 text-lg font-semibold text-text">Quedará bien si</h3>
              <ul className="mt-3 flex flex-col gap-3">
                {s.criterios.map((c) => (
                  <li key={c} className="flex gap-3 text-md leading-relaxed text-text">
                    <span className="mt-1 text-text-dim">
                      <Icon name="bien" size={16} />
                    </span>
                    {c}
                  </li>
                ))}
              </ul>
            </>
          )}

          <h3 className="mt-8 text-lg font-semibold text-text">De dónde salió</h3>
          <p className="mt-2 text-md leading-relaxed whitespace-pre-line text-text">{s.origen.cita}</p>
          <p className="mt-1 text-sm text-text-dim">
            {s.origen.junta}, {hace(s.origen.fecha)}. Rama <span className="font-mono text-xs">{s.ramaTrabajo ?? s.rama}</span>, {s.subida ? "subida" : "sin subir"}.
          </p>

          {docs && docs.length > 0 && (
            <>
              <h3 className="mt-8 text-lg font-semibold text-text">Documentos</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {docs.map((d) => (
                  <button
                    key={d.nombre}
                    type="button"
                    aria-expanded={doc === d.nombre}
                    onClick={() => setDoc(doc === d.nombre ? null : d.nombre)}
                    className={`h-9 cursor-pointer rounded-sm border px-3 font-mono text-xs transition-colors ${doc === d.nombre ? "border-line-3 bg-selected text-text" : "border-line text-text-dim hover:bg-hover hover:text-text"}`}
                  >
                    {d.nombre}
                  </button>
                ))}
              </div>
              {abierto && (
                <div className="mt-4 rounded-md border border-line bg-panel p-5 text-sm leading-relaxed">
                  <Markdown source={abierto.md} />
                </div>
              )}
            </>
          )}
        </article>
      </div>

      {(abierta || s.estado === "aprobada" || s.estado === "fallo" || s.estado === "implementada") && (
        <footer className="shrink-0 border-t border-line px-8 py-4 max-[599px]:px-4">
          <div className="mx-auto max-w-[720px]">
            {error && (
              <p role="alert" className="mb-3 text-sm text-red">
                {error}
              </p>
            )}
            {ocupada === "cambiar" && (
              <p role="status" className="mb-3 flex items-center gap-2 text-sm text-text-dim">
                <span aria-hidden className="pulse-dot h-2 w-2 rounded-full bg-cyan" />
                Reescribiendo la spec. Tarda un par de minutos.
              </p>
            )}
            {d.estado !== "nada" && d.spec === s.id ? (
              <DictadoActivo nombre={s.titulo} onEnviar={(texto) => void decidir("cambiar", texto)} />
            ) : cambio !== null ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (cambio.trim()) void decidir("cambiar", cambio);
                }}
              >
                <label className="block text-sm text-text-dim">
                  {s.falta ? "Responde lo que falta o di qué cambiar" : "Qué hay que cambiar"}
                  <textarea
                    autoFocus
                    rows={3}
                    value={cambio}
                    onChange={(e) => setCambio(e.target.value)}
                    className="mt-2 w-full resize-y rounded-sm border border-line-2 bg-bg px-3 py-2.5 text-md leading-relaxed text-text outline-none focus:border-line-3"
                  />
                </label>
                <div className="mt-2 flex justify-end gap-2">
                  <button type="button" disabled={!!ocupada} onClick={() => setCambio(null)} className={`${BTN} text-text-dim hover:bg-hover hover:text-text`}>
                    Cancelar
                  </button>
                  <button type="submit" disabled={!!ocupada || !cambio.trim()} className={`${BTN} bg-accent-solid text-on-accent`}>
                    Pedir el cambio
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap items-center gap-2 max-[599px]:grid max-[599px]:grid-cols-2 max-[599px]:*:justify-center max-[599px]:*:px-2">
                {abierta && (
                  <>
                    <button
                      type="button"
                      disabled={!!ocupada || !!d.bloqueado}
                      title={d.bloqueado ?? "Dictar un cambio (⌥ Espacio)"}
                      onClick={() => void d.empezar()}
                      className={`${BTN} flex items-center gap-2 bg-text text-bg hover:opacity-90`}
                    >
                      <Icon name="mic" size={16} />
                      {s.falta ? "Dictar la respuesta" : "Dictar un cambio"}
                    </button>
                    <button type="button" disabled={!!ocupada} onClick={() => setCambio("")} className={`${BTN} border border-line-2 text-text hover:bg-hover`}>
                      Escribirlo
                    </button>
                    <button type="button" disabled={!!ocupada} onClick={() => void decidir("descartar")} className={`${BTN} max-[599px]:order-last max-[599px]:col-span-2 text-text-dim hover:bg-hover hover:text-text`}>
                      Descartar
                    </button>
                  </>
                )}
                <span className="flex-1 max-[599px]:hidden" />
                {s.estado === "pendiente" && (
                  <button type="button" disabled={!!ocupada} onClick={() => void decidir("aprobar")} className={`${BTN} border border-line-2 text-text hover:bg-hover`}>
                    {ocupada === "aprobar" ? "Aprobando…" : "Solo aprobar"}
                  </button>
                )}
                {s.estado === "implementada" &&
                  (s.subida ? (
                    <p className="text-sm text-text-dim max-[599px]:col-span-2">
                      Rama <span className="font-mono">{s.ramaTrabajo}</span> subida, {hace(s.subida)}
                    </p>
                  ) : (
                    <button
                      type="button"
                      disabled={!!ocupada}
                      onClick={() => void decidir("subir")}
                      className={`${BTN} max-w-full truncate bg-accent-solid text-on-accent max-[599px]:col-span-2`}
                    >
                      {ocupada === "subir" ? "Subiendo…" : `Subir la rama ${s.ramaTrabajo}`}
                    </button>
                  ))}
                {s.estado !== "borrador" && s.estado !== "implementada" && (
                  <button type="button" disabled={!!ocupada} onClick={() => void decidir("implementar")} className={`${BTN} bg-accent-solid text-on-accent`}>
                    {ocupada === "implementar" ? "Empezando…" : s.estado === "pendiente" ? "Aprobar e implementar" : s.estado === "fallo" ? "Volver a intentar" : "Implementar"}
                  </button>
                )}
              </div>
            )}
          </div>
        </footer>
      )}
    </div>
  );
}
