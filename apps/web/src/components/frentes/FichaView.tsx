"use client";

// Ficha del agente: qué sabe (repos, specs abiertas, palabras) y hasta dónde
// llega solo. Todo sale del agente; lo que falla se dice con su motivo.

import { useCallback, useEffect, useState } from "react";
import type { FrenteFicha, FrenteResumen, RepoState } from "@hermes/shared";
import { PanelState } from "@/components/ui/PanelState";
import { hace, plural } from "@/lib/fechas";
import { editVocabulario, getFicha, syncRepos } from "@/lib/frentes-api";
import { useFrentes } from "@/state/FrentesProvider";
import { AgentAvatar } from "./AgentAvatar";
import { CambiarClave } from "./Candado";
import { Icon } from "./Icon";

export function FichaView({ frente }: { frente: FrenteResumen }) {
  const f = useFrentes();
  const [ficha, setFicha] = useState<FrenteFicha | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actualizando, setActualizando] = useState(false);
  const load = useCallback(async () => {
    try {
      setFicha(await getFicha(frente.id));
      setError(null);
    } catch {
      setError("El agente no respondió.");
    }
  }, [frente.id]);
  useEffect(() => void load(), [load]);

  const actualizar = async () => {
    setActualizando(true);
    try {
      await syncRepos(frente.id);
      await load();
      f.refresh();
    } catch {
      setError("No se pudieron actualizar los repos.");
    }
    setActualizando(false);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="-mx-6 flex h-16 shrink-0 items-center gap-2 border-b border-line px-4 max-[599px]:-mx-4 max-[599px]:px-2">
        <button
          type="button"
          onClick={() => f.setPanel({ view: "chat" })}
          className="flex h-11 cursor-pointer items-center gap-1.5 rounded-sm px-2 text-sm text-text-dim transition-colors hover:bg-hover hover:text-text"
        >
          <Icon name="volver" />
          Volver a la conversación
        </button>
      </header>
      <div className="-mx-6 -mb-5 min-h-0 flex-1 overflow-y-auto px-6 max-[599px]:-mx-4 max-[599px]:px-4">
        <div className="mx-auto w-full max-w-[860px] pt-8 pb-12">
          <div className="flex items-center gap-4">
            <AgentAvatar kind={frente.avatar} size={56} />
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold text-text">{frente.nombre}</h1>
              {frente.proyectos.some((p) => p.name !== frente.nombre) && <p className="text-sm text-text-dim">{frente.proyectos.map((p) => p.name).join(", ")}</p>}
            </div>
          </div>
          {error && (
            <p role="alert" className="mt-5 text-sm text-red">
              {error}
            </p>
          )}
          {!ficha ? (
            !error && <PanelState kind="loading" />
          ) : (
            <>
              {ficha.repos.length > 0 && (
                <Seccion
                  titulo="Repos"
                  accion={
                    <button
                      type="button"
                      onClick={() => void actualizar()}
                      disabled={actualizando}
                      className="h-9 cursor-pointer rounded-sm border border-line-2 px-3 text-sm font-medium text-text transition-colors hover:bg-hover disabled:cursor-wait disabled:opacity-60"
                    >
                      {actualizando ? "Actualizando…" : "Actualizar ahora"}
                    </button>
                  }
                >
                  <p className="mb-2 text-sm text-text-dim">Se actualizan solos cada 30 minutos en una copia aparte. Tus carpetas no se tocan.</p>
                  <ul>
                    {ficha.estadoRepos.map((r) => (
                      <Repo key={r.ruta} r={r} />
                    ))}
                  </ul>
                </Seccion>
              )}
              {ficha.cambios.length > 0 && (
                <Seccion titulo="Specs abiertas en los repos">
                  <ul>
                    {ficha.cambios.map((c) => (
                      <li key={`${c.repo}/${c.cambio}`} className="flex min-h-12 items-center gap-4 border-t border-line py-2 text-sm first:border-t-0">
                        <span className="min-w-0 flex-1 truncate text-text">{c.titulo}</span>
                        <span className="shrink-0 text-text-dim">{c.repo}</span>
                        {c.total > 0 && (
                          <span className="w-[92px] shrink-0 text-right text-text-dim tabular-nums">
                            {c.hechas} de {c.total}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </Seccion>
              )}
              <Vocabulario ficha={ficha} onChange={(vocabulario) => setFicha({ ...ficha, vocabulario })} />
              <Seccion titulo="Cómo te reconoce en las juntas">
                <p className="text-sm leading-relaxed text-text">{ficha.nombresDueno.join(", ")}</p>
                {ficha.noSoyYo.length > 0 && <p className="mt-1 text-sm text-text-dim">Aquí {ficha.noSoyYo.join(" y ")} es otra persona.</p>}
              </Seccion>
              {ficha.privado && (
                <Seccion titulo="Privado">
                  <p className="max-w-[62ch] text-sm leading-relaxed text-text">
                    Las conversaciones y los papeles se guardan solo en esta Mac: no van a la base de datos, a tu servidor ni a la memoria de los demás agentes. Para responder, Claude sí lee lo que le mandas.
                  </p>
                  {ficha.candado && (
                    <>
                      <p className="mt-3 max-w-[62ch] text-sm leading-relaxed text-text">Aquí se abre con tu clave y en el teléfono con tu huella. Se bloquea solo: a los 10 minutos sin uso aquí, y al salir de la app allá.</p>
                      <CambiarClave />
                    </>
                  )}
                </Seccion>
              )}
              <Seccion titulo="Hasta dónde llega">
                <div className="grid gap-6 sm:grid-cols-3">
                  <Lista
                    titulo="Hace solo"
                    items={[
                      ...(ficha.repos.length ? ["Trae lo último de los repos"] : []),
                      ...(ficha.repos.length && ficha.alTerminarJunta ? ["Al terminar cada junta escribe las specs, en una rama que no se sube, y actualiza la nota"] : []),
                      ...(ficha.proyectos.length ? ["Busca en las notas y las juntas de sus proyectos", "Actualiza la nota del proyecto cuando se lo pides"] : ficha.privado ? ["Lee lo que le adjuntas y lo guarda en su carpeta", "Lleva tus pendientes", ...(ficha.finanzas ? ["Registra en tu libro lo que ya pagaste o decidiste"] : [])] : ["Responde y busca en todo lo que Hermes sabe"]),
                    ]}
                  />
                  {ficha.repos.length > 0 && <Lista titulo="Te pide permiso" items={[...(ficha.alTerminarJunta ? [] : ["Sacar specs de una junta: se lo pides en su tarjeta"]), "Implementar una spec", "Lo que pida la terminal mientras implementa"]} />}
                  {ficha.finanzas && <Lista titulo="No puede" items={["Mover plata ni entrar a tus bancos"]} />}
                  {ficha.proyectos.length > 0 && <Lista titulo="No puede" items={["Subir ramas ni cambiar código desde la conversación", "Ver lo de otros agentes"]} />}
                </div>
              </Seccion>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Seccion({ titulo, accion, children }: { titulo: string; accion?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <div className="mb-3 flex min-h-9 items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-text">{titulo}</h2>
        {accion}
      </div>
      {children}
    </section>
  );
}

function Repo({ r }: { r: RepoState }) {
  const c = r.carpeta;
  const mia = c && [c.atras ? `${plural(c.atras, "commit", "commits")} atrás` : "al día", c.cambios ? plural(c.cambios, "cambio sin guardar", "cambios sin guardar") : null].filter(Boolean).join(", ");
  return (
    <li className="flex flex-wrap items-start gap-x-6 gap-y-1 border-t border-line py-3.5 text-sm first:border-t-0">
      <div className="min-w-0 flex-1 basis-[280px]">
        <p className="flex items-center gap-2 text-md text-text">
          <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${r.ok ? "bg-green" : "bg-amber"}`} />
          <span className="truncate font-medium">{r.nombre}</span>
          <span className="shrink-0 font-mono text-xs text-text-dim">{r.base}</span>
        </p>
        <p className="mt-0.5 truncate pl-4 text-text-dim">{r.ultimo ? `${r.ultimo.asunto}, ${hace(r.ultimo.fecha)}` : "Sin commits leídos"}</p>
        {!r.ok && r.error && <p className="mt-1 pl-4 text-text">{r.error}</p>}
      </div>
      {mia && (
        <p className="basis-[220px] text-text-dim max-[599px]:pl-4">
          Tu carpeta: {mia}
          <br />
          <span className="font-mono text-xs">{c.rama}</span>
        </p>
      )}
    </li>
  );
}

function Vocabulario({ ficha, onChange }: { ficha: FrenteFicha; onChange: (v: string[]) => void }) {
  const [nueva, setNueva] = useState("");
  const [todas, setTodas] = useState(false);
  const [error, setError] = useState(false);
  const edit = async (change: { agregar?: string; quitar?: string }) => {
    try {
      const r = await editVocabulario(ficha.id, change);
      onChange(r.vocabulario);
      setError(false);
      return true;
    } catch {
      setError(true);
      return false;
    }
  };
  const ver = todas ? ficha.vocabulario : ficha.vocabulario.slice(0, 24);
  return (
    <Seccion titulo="Palabras que reconoce al dictar">
      <ul className="flex flex-wrap gap-2">
        {ver.map((t) => (
          <li key={t} className="flex h-9 items-center gap-1 rounded-sm border border-line pr-1 pl-3 text-sm text-text">
            {t}
            <button type="button" onClick={() => void edit({ quitar: t })} aria-label={`Quitar ${t}`} className="grid h-7 w-7 cursor-pointer place-items-center rounded-xs text-text-dim hover:bg-hover hover:text-text">
              <Icon name="cerrar" size={12} />
            </button>
          </li>
        ))}
        {ficha.vocabulario.length > ver.length && (
          <li>
            <button type="button" onClick={() => setTodas(true)} className="h-9 cursor-pointer rounded-sm px-3 text-sm text-accent hover:bg-hover">
              Ver las {ficha.vocabulario.length}
            </button>
          </li>
        )}
      </ul>
      <form
        className="mt-3 flex max-w-[380px] gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const t = nueva.trim();
          if (t) void edit({ agregar: t }).then((ok) => ok && setNueva(""));
        }}
      >
        <input
          value={nueva}
          onChange={(e) => setNueva(e.target.value)}
          aria-label="Agregar una palabra"
          placeholder="Un nombre, una sigla, un producto"
          className="h-11 min-w-0 flex-1 rounded-sm border border-line-2 bg-bg px-3 text-sm text-text outline-none placeholder:text-text-faint focus:border-line-3"
        />
        <button type="submit" disabled={!nueva.trim()} className="h-11 cursor-pointer rounded-sm border border-line-2 px-4 text-sm font-medium text-text hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50">
          Agregar
        </button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm text-red">No se pudo guardar.</p>}
    </Seccion>
  );
}

function Lista({ titulo, items }: { titulo: string; items: string[] }) {
  return (
    <div>
      <h3 className="text-sm text-text-dim">{titulo}</h3>
      <ul className="mt-2 flex flex-col gap-2">
        {items.map((x) => (
          <li key={x} className="text-sm leading-relaxed text-text">
            {x}
          </li>
        ))}
      </ul>
    </div>
  );
}
