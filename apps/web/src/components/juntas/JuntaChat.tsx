"use client";

// Chat de una junta, en vivo o ya terminada. No sabe de dónde salen los
// mensajes: el dueño de los datos se los pasa y recibe la pregunta.

import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { juntaClock, type JuntaChatMessage, type QuickAsk } from "@hermes/shared";
import { Copiar } from "@/components/Copiar";
import { Markdown } from "@/components/Markdown";
import { Icon } from "@/components/frentes/Icon";
import { Button } from "@/components/ui/Button";

/** Cuánto crece la caja antes de tener su propio scroll. */
const ALTO_MAX = 160;

export interface JuntaChatProps {
  mensajes: JuntaChatMessage[];
  /** Devuelve el motivo si no se pudo; null si la pregunta salió. */
  onPreguntar(texto: string, cita?: string): Promise<string | null>;
  onDetener(): void;
  rapidas: QuickAsk[];
  /** Qué se puede preguntar, cuando aún no hay nada. */
  vacio: ReactNode;
  cita?: string | null;
  onQuitarCita?(): void;
  /** Qué hace el minuto de una respuesta; null si ahí no hay ninguna línea. Estable. */
  irA?(ms: number): (() => void) | null;
  /** Sube para llevar el foco a la caja. */
  foco?: number;
  compacto?: boolean;
  /** Por qué no se puede preguntar ahora mismo. */
  bloqueado?: string | null;
}

export function JuntaChat({ mensajes, onPreguntar, onDetener, rapidas, vacio, cita, onQuitarCita, irA, foco = 0, compacto = false, bloqueado }: JuntaChatProps) {
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [lejos, setLejos] = useState(false);
  const lista = useRef<HTMLDivElement>(null);
  const caja = useRef<HTMLTextAreaElement>(null);
  const pegado = useRef(true);
  const escribiendo = mensajes.some((m) => m.status === "writing");

  useEffect(() => {
    if (foco > 0) caja.current?.focus();
  }, [foco]);

  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    el.style.height = "auto";
    // Oculto (en la otra pestaña) mide 0: se queda en su alto natural.
    if (el.scrollHeight) el.style.height = `${Math.min(el.scrollHeight, ALTO_MAX)}px`;
  }, [texto]);

  const alFinal = useCallback(() => {
    pegado.current = true;
    setLejos(false);
    lista.current?.scrollTo({ top: lista.current.scrollHeight });
  }, []);

  // Sigue la respuesta mientras se escribe, salvo que se haya subido a releer.
  useEffect(() => {
    if (pegado.current) lista.current?.scrollTo({ top: lista.current.scrollHeight });
  }, [mensajes]);

  // Estaba oculto (otra pestaña) o cambió de alto: sin esto reaparece arriba del todo.
  useEffect(() => {
    const el = lista.current;
    if (!el) return;
    const obs = new ResizeObserver(() => pegado.current && el.scrollTo({ top: el.scrollHeight }));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const enviar = async (pregunta: string, sobre: string | null | undefined, propia: boolean) => {
    const t = pregunta.trim();
    if (!t || bloqueado) return;
    setError(null);
    if (propia) setTexto("");
    if (sobre && sobre === cita) onQuitarCita?.();
    alFinal();
    const motivo = await onPreguntar(t, sobre ?? undefined).catch(() => "No pude enviar la pregunta.");
    if (!motivo) return;
    setError(motivo);
    // Lo escrito no se pierde (ni pisa lo que se haya empezado a escribir después).
    if (propia) setTexto((actual) => actual || pregunta);
  };
  const enviarRef = useRef(enviar);
  enviarRef.current = enviar;
  const repetir = useCallback((t: string, q?: string) => void enviarRef.current(t, q, false), []);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1">
        <div
          ref={lista}
          role="log"
          aria-label="Chat de la junta"
          aria-busy={escribiendo}
          onScroll={(e) => {
            const el = e.currentTarget;
            pegado.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
            setLejos(!pegado.current);
          }}
          className="h-full overflow-y-auto overscroll-contain pr-1"
        >
          {mensajes.length === 0 ? (
            <p className="py-1 text-sm leading-relaxed text-text-dim">{vacio}</p>
          ) : (
            <ol className="flex flex-col gap-4 py-1">
              {mensajes.map((m, i) => (
                <Mensaje key={m.id} m={m} pregunta={mensajes[i - 1]} irA={irA} onRepetir={repetir} />
              ))}
            </ol>
          )}
        </div>
        {lejos && (
          <button
            type="button"
            onClick={alFinal}
            className="absolute bottom-2 left-1/2 flex h-7 -translate-x-1/2 cursor-pointer items-center gap-1.5 rounded-full border border-line-2 bg-panel px-3 text-xs text-text shadow-[var(--shadow-pop)] transition-colors hover:bg-hover"
          >
            <Icon name="alfinal" size={12} /> Ir al final
          </button>
        )}
      </div>

      <div className="shrink-0 pt-2.5">
        <div className={`mb-2 flex gap-1.5 ${mensajes.length || compacto ? "overflow-x-auto [scrollbar-width:none]" : "flex-wrap"}`}>
          {rapidas.map((r) => (
            <Button key={r.id} disabled={!!bloqueado} onClick={() => void enviar(r.ask, null, false)}>
              {r.label}
            </Button>
          ))}
        </div>
        {error && (
          <p role="alert" className="mb-2 flex items-start gap-2 text-xs text-text">
            <span aria-hidden className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full bg-red" />
            {error}
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void enviar(texto, cita, true);
          }}
          className="rounded-md border border-line-2 bg-panel transition-colors focus-within:border-accent"
        >
          {cita && (
            <div className="flex items-start gap-2 border-b border-line py-1.5 pr-1.5 pl-3">
              <p className="line-clamp-2 min-w-0 flex-1 py-0.5 text-xs text-text-dim">Sobre: {cita}</p>
              <button type="button" onClick={onQuitarCita} aria-label="Quitar la cita" title="Quitar la cita" className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-xs text-text-dim hover:bg-hover hover:text-text">
                <Icon name="cerrar" size={13} />
              </button>
            </div>
          )}
          <div className="flex items-end gap-1 p-1.5">
            <textarea
              ref={caja}
              rows={1}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                e.preventDefault();
                void enviar(texto, cita, true);
              }}
              maxLength={4_000}
              aria-label="Pregúntale a la junta"
              placeholder={bloqueado ?? "Pregúntale a la junta"}
              className="min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1.5 text-sm text-text outline-none placeholder:text-text-faint max-lg:text-md"
            />
            {escribiendo && !texto.trim() ? (
              <button type="button" onClick={onDetener} aria-label="Detener la respuesta" title="Detener la respuesta" className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-sm bg-selected text-text hover:bg-hover">
                <Icon name="parar" size={16} />
              </button>
            ) : (
              <button type="submit" disabled={!texto.trim() || !!bloqueado} aria-label="Enviar" title="Enviar" className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-sm bg-accent-solid text-on-accent transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:bg-selected disabled:text-text-faint">
                <Icon name="enviar" size={16} />
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

/** Memo: la junta cambia varias veces por segundo y los mensajes viejos no. */
const Mensaje = memo(function Mensaje({
  m,
  pregunta,
  irA,
  onRepetir,
}: {
  m: JuntaChatMessage;
  pregunta?: JuntaChatMessage;
  irA?: JuntaChatProps["irA"];
  onRepetir(texto: string, cita?: string): void;
}) {
  if (m.role === "user") {
    return (
      <li className="flex flex-col items-end gap-1">
        <div className="max-w-[88%] rounded-md bg-selected px-3 py-2">
          {m.quote && <p className="mb-1 line-clamp-2 text-xs text-text-dim">Sobre: {m.quote}</p>}
          <p className="text-sm leading-relaxed break-words whitespace-pre-wrap text-text">{m.text}</p>
        </div>
        {m.atMs !== undefined && <span className="font-mono text-2xs text-text-faint tabular-nums">{juntaClock(m.atMs)}</span>}
      </li>
    );
  }
  const fallo = m.status === "error";
  return (
    <li className="min-w-0 text-sm text-text">
      {m.text ? (
        fallo ? (
          <p className="flex items-start gap-2 leading-relaxed">
            <span aria-hidden className="mt-[8px] h-1.5 w-1.5 shrink-0 rounded-full bg-red" />
            {m.text}
          </p>
        ) : (
          <Markdown source={m.text} irA={irA} />
        )
      ) : (
        <p className="flex items-center gap-2 text-text-dim">
          {m.status === "writing" && <span aria-hidden className="pulse-dot h-1.5 w-1.5 rounded-full bg-cyan" />}
          {m.status === "writing" ? "Pensando…" : "Detenida."}
        </p>
      )}
      {m.status !== "writing" && (
        <div className="mt-0.5 -ml-2 flex items-center gap-1">
          {!fallo && m.text && <Copiar texto={m.text} etiqueta="Copiar la respuesta" />}
          {m.status === "stopped" && m.text && <span className="text-xs text-text-faint">Detenida</span>}
          {fallo && pregunta?.role === "user" && (
            <Button variant="ghost" onClick={() => onRepetir(pregunta.text, pregunta.quote)}>
              Reintentar
            </Button>
          )}
        </div>
      )}
    </li>
  );
});
