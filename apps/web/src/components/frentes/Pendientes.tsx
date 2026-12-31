"use client";

// Lo pendiente, fijo arriba de la conversación: se marca, se le pone fecha o se
// agrega sin escribirle al agente. Lo que él anota aparece aquí solo.

import { useCallback, useEffect, useState } from "react";
import { abiertos, aprieta, cuandoToca, type FrenteResumen, type Pendiente } from "@hermes/shared";
import { addPendiente, editPendiente, getPendientes } from "@/lib/frentes-api";
import { plural } from "@/lib/fechas";
import { useFrentes } from "@/state/FrentesProvider";
import { Icon } from "./Icon";

/** Los que se ven sin abrir la lista. */
const A_LA_VISTA = 3;
const CAMPO = "h-10 rounded-sm border border-line-2 bg-panel px-3 text-sm text-text placeholder:text-text-dim";

export function Pendientes({ frente }: { frente: FrenteResumen }) {
  const { refresh, turno } = useFrentes();
  const [datos, setDatos] = useState<{ hoy: string; lista: Pendiente[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [todos, setTodos] = useState(false);
  const [nuevo, setNuevo] = useState(false);
  const [texto, setTexto] = useState("");
  const [fecha, setFecha] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [recien, setRecien] = useState<Pendiente | null>(null);

  const cargar = useCallback(async () => {
    try {
      setDatos(await getPendientes(frente.id));
      setError(null);
    } catch {
      setError("No se pudieron leer los pendientes.");
    }
  }, [frente.id]);
  // Cambia cuando el agente termina de responder o cuando la barra trae otra cuenta.
  const responde = !!turno;
  const cuenta = `${frente.pendientes?.abiertos}|${frente.pendientes?.sigue}`;
  useEffect(() => void cargar(), [cargar, responde, cuenta]);

  const guardar = async (hacer: () => Promise<unknown>) => {
    setOcupado(true);
    let bien = true;
    try {
      await hacer();
      await cargar();
      refresh();
    } catch {
      bien = false;
      setError("No se guardó. Vuelve a intentarlo.");
    }
    setOcupado(false);
    return bien;
  };
  const marcar = async (p: Pendiente) => {
    if (await guardar(() => editPendiente(frente.id, p.id, { hecho: true }))) setRecien(p);
  };
  const deshacer = async (p: Pendiente) => {
    if (await guardar(() => editPendiente(frente.id, p.id, { hecho: false }))) setRecien(null);
  };
  const agregar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!texto.trim() || ocupado) return;
    if (!(await guardar(() => addPendiente(frente.id, { texto, ...(fecha ? { fecha } : {}) })))) return;
    setTexto("");
    setFecha("");
    setNuevo(false);
  };

  const lista = abiertos(datos?.lista ?? []);
  const visibles = todos ? lista : lista.slice(0, A_LA_VISTA);

  return (
    <section aria-label="Pendientes" className="-mx-6 shrink-0 border-b border-line px-6 py-3 max-[599px]:-mx-4 max-[599px]:px-4">
      <div className="mx-auto w-full max-w-[760px]">
        <div className="flex min-h-9 items-center gap-3">
          <h2 className="text-md font-semibold text-text">Pendientes</h2>
          <span className="flex-1" />
          <button
            type="button"
            aria-expanded={nuevo}
            onClick={() => setNuevo(!nuevo)}
            className="-mr-3 flex h-9 cursor-pointer items-center gap-1.5 rounded-sm px-3 text-sm text-text-dim transition-colors hover:bg-hover hover:text-text"
          >
            <Icon name={nuevo ? "cerrar" : "mas"} size={16} />
            {nuevo ? "Cerrar" : "Agregar"}
          </button>
        </div>
        {nuevo && (
          <form onSubmit={(e) => void agregar(e)} className="flex flex-wrap gap-2 py-2">
            <input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={200} aria-label="Qué tienes que hacer" placeholder="Qué tienes que hacer" className={`${CAMPO} min-w-0 flex-1 basis-[220px]`} />
            <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} aria-label="Para cuándo" className={CAMPO} />
            <button type="submit" disabled={!texto.trim() || ocupado} className="h-10 cursor-pointer rounded-sm border border-line-2 px-4 text-sm font-medium text-text transition-colors hover:bg-hover disabled:cursor-default disabled:opacity-60">
              Guardar
            </button>
          </form>
        )}
        {error && (
          <p role="alert" className="py-1 text-sm text-red">
            {error}
          </p>
        )}
        {datos && !lista.length && !nuevo && <p className="pb-1 text-sm text-text-dim">Nada pendiente.</p>}
        <ul className={todos ? "max-h-[40vh] overflow-y-auto" : ""}>
          {datos &&
            visibles.map((p) => (
              <li key={p.id} className="flex items-start gap-1 border-t border-line first:border-t-0">
                <button
                  type="button"
                  onClick={() => void marcar(p)}
                  disabled={ocupado}
                  aria-label={`Marcar hecho: ${p.texto}`}
                  title="Marcar hecho"
                  className="group -ml-2.5 grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-sm disabled:cursor-wait"
                >
                  <span className="grid h-5 w-5 place-items-center rounded-full border border-line-2 text-transparent transition-colors group-hover:border-accent-solid group-hover:text-text">
                    <Icon name="bien" size={14} />
                  </span>
                </button>
                <span className="min-w-0 flex-1 py-2.5 text-sm text-text [overflow-wrap:anywhere]">
                  {p.texto}
                  {p.nota && <span className="block text-text-dim">{p.nota}</span>}
                </span>
                <span className={`shrink-0 py-2.5 text-right text-sm ${aprieta(p, datos.hoy) ? "font-medium text-amber" : "text-text-dim"}`}>{cuandoToca(p, datos.hoy)}</span>
              </li>
            ))}
        </ul>
        {(lista.length > A_LA_VISTA || recien) && (
          <div className="flex min-h-9 flex-wrap items-center gap-x-4 text-sm text-text-dim">
            {lista.length > A_LA_VISTA && (
              <button type="button" aria-expanded={todos} onClick={() => setTodos(!todos)} className="h-9 cursor-pointer underline-offset-4 hover:text-text hover:underline">
                {todos ? "Ver menos" : `Ver ${plural(lista.length - A_LA_VISTA, "pendiente más", "pendientes más")}`}
              </button>
            )}
            {recien && (
              <span role="status" className="flex min-w-0 items-center gap-2">
                <span className="truncate">Hecho: {recien.texto}</span>
                <button type="button" onClick={() => void deshacer(recien)} className="h-9 shrink-0 cursor-pointer font-medium text-text underline-offset-4 hover:underline">
                  Deshacer
                </button>
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
