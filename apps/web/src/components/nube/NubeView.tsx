"use client";

// NUBE (/nube): lo que corre en el servidor propio, no en este computador.
// Tres cosas y nada más: si el servidor está vivo, pedirle algo, y ver qué hizo.
// Todo sale del buzón del servidor; sin noticias recientes se dice, no se supone.

import { useEffect, useRef, useState } from "react";
import { hilosDeNube, nubeViva, tareaAbierta, type EstadoTareaNube, type HiloNube, type NubeVista, type ServidorNube, type TareaNube } from "@hermes/shared";
import { Markdown } from "@/components/Markdown";
import { Button } from "@/components/ui/Button";
import { PanelState } from "@/components/ui/PanelState";
import { ViewHeader } from "@/components/ui/ViewHeader";
import { Telefonos } from "./Telefonos";
import { EN_NUBE, detenerEnNube, entregarDeNube, mirarNube, pedirANube, refrescarNube, seguirEnNube, useNube } from "@/lib/nube-api";

type Lista = Extract<NubeVista, { configurada: true }>;

const ESTADO: Record<EstadoTareaNube, { texto: string; clase: string }> = {
  en_espera: { texto: "En espera", clase: "bg-amber" },
  corriendo: { texto: "Corriendo", clase: "bg-accent-solid pulse-dot" },
  lista: { texto: "Lista", clase: "bg-green" },
  fallo: { texto: "Falló", clase: "bg-red" },
  detenida: { texto: "Detenida", clase: "bg-text-faint" },
};

const corto = (repo: string) => repo.split("/")[1] ?? repo;
const cuando = (ms: number) => new Date(ms).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function duracion(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${s % 60} s`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  return `${Math.floor(s / 86400)} d ${Math.floor((s % 86400) / 3600)} h`;
}

function Punto({ estado }: { estado: EstadoTareaNube }) {
  return <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${ESTADO[estado].clase}`} />;
}

/** Reloj propio solo mientras algo corre. */
function useReloj(activo: boolean): number {
  const [n, set] = useState(() => Date.now());
  useEffect(() => {
    if (!activo) return;
    const t = setInterval(() => set(Date.now()), 1000);
    return () => clearInterval(t);
  }, [activo]);
  return n;
}

export function NubeView({ active }: { active: boolean }) {
  const foto = useNube();
  const [elegida, setElegida] = useState<string | null>(null);
  useEffect(() => {
    mirarNube(active);
    return () => mirarNube(false);
  }, [active]);

  const vista = foto.estado === "lista" ? foto.vista : foto.estado === "sin_agente" ? foto.previa : undefined;
  const lista = vista?.ok && vista.configurada ? vista : null;

  let cuerpo: React.ReactNode;
  if (lista) {
    const hilos = hilosDeNube(lista.tareas);
    const hilo = hilos.find((h) => h.vueltas.some((t) => t.id === elegida)) ?? hilos[0];
    cuerpo = (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 pb-8">
        {foto.estado === "sin_agente" && <p role="status" className="text-sm text-amber">Hermes no responde. Esto es lo último que vi; la tarea puede seguir en la nube.</p>}
        <Servidor s={lista.servidor} ahora={lista.ahora} />
        <Entrada s={lista.servidor} ahora={lista.ahora} />
        <Telefonos />
        <Pedir lista={lista} alMandar={setElegida} />
        {hilo ? (
          <div className="grid min-w-0 gap-x-8 gap-y-6 min-[900px]:grid-cols-[260px_minmax(0,1fr)]">
            <nav aria-label="Tareas en la nube" className="min-w-0">
              <h2 className="mb-2 text-sm font-medium text-text">Tareas</h2>
              <ul className="flex max-h-[60vh] min-[900px]:-mx-2 flex-col gap-0.5 overflow-y-auto max-[899px]:max-h-56">
                {hilos.map(({ id, vueltas, ultima: t }) => (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => setElegida(id)}
                      aria-current={id === hilo.id ? "true" : undefined}
                      className={`flex w-full cursor-pointer flex-col gap-0.5 rounded-sm px-2 py-2 text-left transition-colors ${id === hilo.id ? "bg-selected" : "hover:bg-hover"}`}
                    >
                      <span className="w-full truncate text-sm text-text">{vueltas[0]!.pedido}</span>
                      <span className="flex items-center gap-1.5 text-xs text-text-dim">
                        <Punto estado={t.estado} />
                        {ESTADO[t.estado].texto}, {corto(t.repo)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
            <Hilo key={hilo.id} h={hilo} />
          </div>
        ) : (
          <PanelState kind="empty" title="Todavía no has pedido nada" hint="Lo que mandes corre en Azure y aparece aquí paso a paso." />
        )}
      </div>
    );
  } else if (foto.estado === "sin_agente") cuerpo = <PanelState kind="offline" title="Hermes no responde" retry={() => void refrescarNube()} />;
  else if (vista && !vista.ok) cuerpo = <PanelState kind="error" title="No pude leer la nube" hint={vista.error} retry={() => void refrescarNube()} />;
  else if (vista) cuerpo = <PanelState kind="empty" title="Esta máquina no tiene nube" hint="Se configura en infra/nube y con el archivo nube.json de Hermes." />;
  else cuerpo = <PanelState kind="loading" title="Preguntando al servidor" />;

  return (
    <>
      <ViewHeader title="Nube" />
      <div className="min-h-0 flex-1 overflow-y-auto">{cuerpo}</div>
    </>
  );
}

function Servidor({ s, ahora }: { s: ServidorNube | null; ahora: number }) {
  const viva = nubeViva(s, ahora);
  const datos: [string, string][] = viva
    ? [
        ["Memoria", `${(s!.memoriaMb / 1024).toFixed(1)} de ${(s!.memoriaTotalMb / 1024).toFixed(1)} GB`],
        ["Procesador", `${Math.min(100, Math.round((s!.carga / s!.nucleos) * 100))} % de ${s!.nucleos} núcleos`],
        ...(s!.maximo ? ([["Tareas", `${s!.tareas?.length ?? 0} de ${s!.maximo} a la vez`]] as [string, string][]) : []),
        ["Encendido", duracion(s!.encendidoS * 1000)],
        ...(s!.respaldoAt ? ([["Respaldo", ahora - s!.respaldoAt > 36 * 3600_000 ? `atrasado, ${cuando(s!.respaldoAt)}` : cuando(s!.respaldoAt)]] as [string, string][]) : []),
      ]
    : [];
  return (
    <section aria-label="Servidor" className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
      <div className="flex min-w-0 items-start gap-2.5">
        <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${viva ? "bg-green" : "bg-red"}`} />
        <div className="min-w-0">
          <p className="text-md font-medium text-text">{viva ? "Tu servidor en Azure está encendido" : "Tu servidor en Azure no reporta"}</p>
          <p className="text-sm text-text-dim">
            {viva
              ? `Reportó hace ${duracion(ahora - s!.at)}. Las tareas corren allá, no en este computador.`
              : s
                ? `La última señal fue el ${cuando(s.at)}. Lo que pidas queda en espera.`
                : "Todavía no ha dado ninguna señal."}
          </p>
        </div>
      </div>
      {datos.length > 0 && (
        <dl className="flex flex-wrap gap-x-7 gap-y-2">
          {datos.map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-text-dim">{k}</dt>
              <dd className="text-sm text-text tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/** Hablar con el Hermes de la nube desde el teléfono. Si ya estás en él, no hace falta decirlo. */
function Entrada({ s, ahora }: { s: ServidorNube | null; ahora: number }) {
  const e = s?.entrada;
  if (EN_NUBE || !e || !nubeViva(s, ahora)) return null;
  const abrir = "inline-flex h-9 shrink-0 items-center rounded-sm border border-line-3 px-3 text-sm text-text transition-colors hover:bg-hover";
  return (
    <section aria-label="Hermes en la nube" className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 rounded-lg border border-line bg-panel p-4">
      <div className="min-w-0">
        <p className="text-base font-medium text-text">{e.direccion ? "Hermes responde desde la nube" : "Falta conectar Hermes con tus aparatos"}</p>
        <p className="text-sm break-words text-text-dim">
          {e.direccion ? `Abre ${e.direccion.replace(/^https?:\/\//, "")} en un aparato con Tailscale.` : "Entra con tu cuenta de Tailscale una sola vez. Después instala Tailscale en el teléfono con la misma cuenta."}
        </p>
      </div>
      {(e.direccion ?? e.enlace) && (
        <a href={e.direccion ?? e.enlace} target="_blank" rel="noreferrer" className={abrir}>
          {e.direccion ? "Abrir" : "Conectar"}
        </a>
      )}
    </section>
  );
}

function Pedir({ lista, alMandar }: { lista: Lista; alMandar: (id: string) => void }) {
  const [repo, setRepo] = useState(lista.repos[0]?.repo ?? "");
  const [pedido, setPedido] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [mandando, setMandando] = useState(false);
  const mandar = async () => {
    if (mandando || !pedido.trim()) return;
    setMandando(true);
    setError(null);
    const r = await pedirANube(repo, pedido);
    setMandando(false);
    if (!r.ok) return setError(r.error);
    setPedido("");
    if (r.id) alMandar(r.id);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void mandar();
      }}
      className="rounded-lg border border-line bg-panel p-3 focus-within:border-line-3"
    >
      <label htmlFor="nube-pedido" className="sr-only">Qué hay que hacer</label>
      <textarea
        id="nube-pedido"
        value={pedido}
        rows={3}
        onChange={(e) => setPedido(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void mandar();
          }
        }}
        placeholder="Pídele un cambio a la nube"
        className="block w-full resize-y bg-transparent px-1 text-base text-text outline-none placeholder:text-text-dim"
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <label className="flex min-w-0 items-center gap-2 text-sm text-text-dim">
          Repo
          <select value={repo} onChange={(e) => setRepo(e.target.value)} className="h-8 min-w-0 cursor-pointer rounded-sm border border-line bg-panel px-2 text-sm text-text">
            {lista.repos.map((r) => (
              <option key={r.repo} value={r.repo}>{corto(r.repo)}</option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="primary" size="md" disabled={mandando || !pedido.trim()}>
          {mandando ? "Mandando…" : "Correr en la nube"}
        </Button>
      </div>
      {error && <p role="alert" className="mt-2 px-1 text-sm text-red">{error}</p>}
    </form>
  );
}

/** Una tarea es una conversación: lo de antes queda plegado y lo último se ve completo. */
function Hilo({ h }: { h: HiloNube }) {
  const antes = h.vueltas.slice(0, -1);
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {antes.length > 0 && (
        <section aria-label="Lo que ya pediste" className="flex flex-col gap-2">
          {antes.map((t) => (
            <details key={t.id} className="rounded-sm border border-line px-3 py-2">
              <summary className="cursor-pointer truncate text-sm text-text-dim">
                {ESTADO[t.estado].texto}: {t.pedido}
              </summary>
              <p className="mt-2 text-sm break-words whitespace-pre-wrap text-text">{t.pedido}</p>
              {t.resumen && (
                <div className="mt-2 max-w-[70ch] text-sm break-words text-text-dim">
                  <Markdown source={t.resumen} />
                </div>
              )}
            </details>
          ))}
        </section>
      )}
      <Detalle key={h.ultima.id} t={h.ultima} pr={h.pr} />
      {!tareaAbierta(h.ultima) && h.ultima.pr?.estado !== "enviando" && <Seguir key={`seguir-${h.ultima.id}`} id={h.id} />}
    </div>
  );
}

/** Responderle a la tarea: conserva los cambios y lo que ya se habló. */
function Seguir({ id }: { id: string }) {
  const [texto, setTexto] = useState("");
  const [mandando, setMandando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mandar = async () => {
    if (mandando || !texto.trim()) return;
    setMandando(true);
    setError(null);
    const r = await seguirEnNube(id, texto);
    setMandando(false);
    if (r.ok) setTexto("");
    else setError(r.error);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void mandar();
      }}
      className="rounded-lg border border-line bg-panel p-3 focus-within:border-line-3"
    >
      <label htmlFor="nube-seguir" className="sr-only">Responder a esta tarea</label>
      <textarea
        id="nube-seguir"
        value={texto}
        rows={2}
        maxLength={8000}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void mandar();
          }
        }}
        placeholder="Responde o pide un ajuste"
        className="block w-full resize-y bg-transparent px-1 text-base text-text outline-none placeholder:text-text-dim"
      />
      <div className="mt-2 flex justify-end">
        <Button type="submit" size="md" disabled={mandando || !texto.trim()}>{mandando ? "Mandando…" : "Seguir"}</Button>
      </div>
      {error && <p role="alert" className="mt-2 px-1 text-sm text-red">{error}</p>}
    </form>
  );
}

function Detalle({ t, pr }: { t: TareaNube; pr?: TareaNube["pr"] }) {
  const abierta = tareaAbierta(t);
  const reloj = useReloj(abierta);
  const [deteniendo, setDeteniendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fin = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (abierta) fin.current?.scrollIntoView({ block: "nearest" });
  }, [abierta, t.pasos.length]);
  const tiempo = t.inicioAt ? duracion((t.finAt ?? reloj) - t.inicioAt) : null;

  return (
    <article className="flex min-w-0 flex-col gap-5" aria-label="Tarea">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="flex items-center gap-2 text-sm text-text">
            <Punto estado={t.estado} />
            {ESTADO[t.estado].texto}
            {tiempo && <span className="text-text-dim tabular-nums">{t.finAt ? `en ${tiempo}` : tiempo}</span>}
          </p>
          {abierta && (
            <Button
              size="sm"
              variant="danger"
              disabled={deteniendo}
              onClick={async () => {
                setDeteniendo(true);
                const r = await detenerEnNube(t.id);
                if (!r.ok) {
                  setError(r.error);
                  setDeteniendo(false);
                }
              }}
            >
              {deteniendo ? "Deteniendo…" : "Detener"}
            </Button>
          )}
        </div>
        <p className="text-base break-words whitespace-pre-wrap text-text">{t.pedido}</p>
        <p className="text-sm break-words text-text-dim">
          {[t.repo, t.rama, cuando(t.creadaAt), t.modelo].filter(Boolean).join(", ")}
        </p>
        {error && <p role="alert" className="text-sm text-red">{error}</p>}
      </header>

      {t.resumen && (
        <section>
          <h3 className="mb-1.5 text-sm font-medium text-text">Resultado</h3>
          <div className="max-w-[70ch] text-sm break-words text-text">
            <Markdown source={t.resumen} />
          </div>
        </section>
      )}

      {t.parche ? (
        <section className="min-w-0">
          <h3 className="mb-1.5 text-sm font-medium text-text">
            {t.archivos?.length === 1 ? "1 archivo cambiado" : `${t.archivos?.length ?? 0} archivos cambiados`}
          </h3>
          <Cambios parche={t.parche} />
          {t.parcheCortado && <p className="mt-2 text-sm text-amber">Los cambios son muy largos: aquí se ve solo el comienzo.</p>}
        </section>
      ) : (
        t.estado === "lista" && <p className="text-sm text-text-dim">No cambió ningún archivo.</p>
      )}

      {t.comprobacion && (
        <section>
          <p className="flex items-center gap-2 text-sm text-text">
            <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${t.comprobacion.ok ? "bg-green" : "bg-red"}`} />
            {t.comprobacion.ok ? "Las pruebas del repo pasaron" : "Las pruebas del repo fallaron"}
          </p>
          {t.comprobacion.salida && (
            <pre className="mt-2 max-h-64 overflow-auto rounded-sm border border-line bg-panel-2 px-3 py-2 font-mono text-xs leading-5 whitespace-pre-wrap text-text-dim">{t.comprobacion.salida}</pre>
          )}
        </section>
      )}

      {t.parche && !abierta && t.estado !== "detenida" && <Entrega t={t} previo={pr} />}

      <section>
        <h3 className="mb-2 text-sm font-medium text-text">Qué fue haciendo</h3>
        {t.pasos.length ? (
          <ol className="flex flex-col gap-1.5">
            {t.pasos.map((p, i) => (
              <li key={`${p.at}-${i}`} ref={i === t.pasos.length - 1 ? fin : undefined} title={p.tipo === "accion" ? p.texto : undefined} className={`text-sm ${p.tipo === "texto" ? "break-words text-text" : "truncate text-text-dim"}`}>
                {p.texto}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-text-dim">
            {t.estado === "en_espera" ? "El servidor todavía no la toma." : t.estado === "corriendo" ? "Preparando el contenedor y el código…" : "No alcanzó a reportar pasos."}
          </p>
        )}
      </section>
    </article>
  );
}

/** Subir lo hecho a GitHub: el dueño ve y corrige lo que se va a publicar antes de tocar el botón. */
function Entrega({ t, previo }: { t: TareaNube; previo?: TareaNube["pr"] }) {
  const [abierto, setAbierto] = useState(false);
  const [titulo, setTitulo] = useState(() => (t.pedido.split("\n")[0] ?? "").slice(0, 100));
  const [texto, setTexto] = useState(t.resumen ?? "");
  const [mandado, setMandado] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pr = t.pr;
  // Entre el clic y que el servidor lo tome no hay noticia: se muestra como enviando.
  const enviando = pr?.estado === "enviando" || (mandado !== null && (!pr || pr.at < mandado));

  if (pr?.estado === "listo")
    return (
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text">
        <span aria-hidden className="h-2 w-2 rounded-full bg-green" />
        Pull request #{pr.numero} abierto en GitHub.
        <a href={pr.url} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center rounded-sm border border-line-3 px-3 text-text transition-colors hover:bg-hover">
          Revisar
        </a>
      </p>
    );
  if (enviando) return <p role="status" className="text-sm text-text-dim">Subiendo la rama y abriendo el pull request…</p>;

  const fallo = error ?? (pr?.estado === "fallo" ? pr.error : null);
  const campo = "w-full rounded-sm border border-line bg-panel px-3 py-2 text-sm text-text outline-none focus:border-line-3";
  return (
    <section aria-label="Entregar en GitHub" className="flex flex-col gap-3">
      {fallo && <p role="alert" className="text-sm text-red">{fallo}</p>}
      {!abierto ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" size="md" onClick={() => setAbierto(true)}>{previo ? "Actualizar pull request" : "Crear pull request"}</Button>
          <p className="text-sm text-text-dim">{previo ? `Lo último todavía no está en el #${previo.numero}.` : "Todavía no está en GitHub."}</p>
        </div>
      ) : (
        <form
          className="flex max-w-[70ch] flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            const ahora = Date.now();
            const r = await entregarDeNube(t.id, titulo, texto);
            if (r.ok) setMandado(ahora - 60_000);
            else setError(r.error);
          }}
        >
          <label className="flex flex-col gap-1 text-sm text-text-dim">
            Título
            <input value={titulo} maxLength={200} onChange={(e) => setTitulo(e.target.value)} className={campo} />
          </label>
          <label className="flex flex-col gap-1 text-sm text-text-dim">
            Descripción
            <textarea value={texto} rows={8} maxLength={20_000} onChange={(e) => setTexto(e.target.value)} className={`${campo} resize-y`} />
          </label>
          <p className="text-sm text-text-dim">Va a {t.repo} en una rama aparte. Lo lee quien pueda ver ese repo; si es público, cualquiera.</p>
          <div className="flex gap-2">
            <Button type="submit" variant="primary" size="md" disabled={!titulo.trim()}>Publicar en GitHub</Button>
            <Button type="button" variant="ghost" size="md" onClick={() => setAbierto(false)}>Cancelar</Button>
          </div>
        </form>
      )}
    </section>
  );
}

function Cambios({ parche }: { parche: string }) {
  const lineas = parche.split("\n");
  const [todo, setTodo] = useState(false);
  const TOPE = 60;
  return (
    <>
      <pre className="overflow-x-auto rounded-sm border border-line bg-panel-2 py-2 font-mono text-xs leading-5">
        {(todo ? lineas : lineas.slice(0, TOPE)).map((l, i) => (
          <div
            key={i}
            className={`w-max min-w-full px-3 ${
              /^\+(?!\+\+)/.test(l) ? "bg-green/10 text-text" : /^-(?!--)/.test(l) ? "bg-red/10 text-text" : "text-text-dim"
            }`}
          >
            {l || " "}
          </div>
        ))}
      </pre>
      {!todo && lineas.length > TOPE && (
        <Button size="sm" variant="ghost" className="mt-1" onClick={() => setTodo(true)}>
          Ver las {lineas.length} líneas
        </Button>
      )}
    </>
  );
}
