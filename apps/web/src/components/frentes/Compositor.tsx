"use client";

// Donde se le habla al agente: escribir, pegar una transcripción o dictar. El
// dictado ocupa este mismo lugar, así lo que dijo el agente sigue a la vista.

import { useEffect, useRef, useState } from "react";
import { respondiendo } from "@hermes/shared";
import { plural, reloj } from "@/lib/fechas";
import { useVoiceConnect } from "@/hooks/useVoiceConnect";
import { useDictation } from "@/state/DictationProvider";
import { useFrentes } from "@/state/FrentesProvider";
import { useJuntas } from "@/state/JuntasProvider";
import { Button } from "@/components/ui/Button";
import { getModelos, type ModelosChat } from "@/lib/frentes-api";
import { Bandeja } from "./Adjuntos";
import { Cola } from "./Cola";
import { Icon } from "./Icon";
import { Menu } from "./Menu";

/** Un texto largo y con muchas líneas es casi siempre una transcripción pegada. */
const parecida = (t: string) => t.length > 2500 && t.split("\n").length > 15;

/** El mismo campo para escribir, dictar y revisar: una píldora con botones redondos. */
const CAMPO = "rounded-[24px] border border-line-2 bg-panel p-[5px] transition-colors focus-within:border-line-3";
const REDONDO =
  "grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full transition-[opacity,background-color,color] disabled:cursor-not-allowed disabled:opacity-40 max-[599px]:h-10 max-[599px]:w-10";
const SUAVE = `${REDONDO} bg-selected text-text-dim hover:text-text`;
const FUERTE = `${REDONDO} bg-text text-bg hover:opacity-90`;

export function Compositor({ onTranscripcion }: { onTranscripcion: (text: string) => void }) {
  const d = useDictation();
  const f = useFrentes();
  const activo = f.list.find((x) => x.id === d.frente) ?? f.active;
  if (d.estado !== "nada" && !d.spec) {
    return (
      <>
        {activo && <Bandeja frente={activo.id} />}
        <DictadoActivo nombre={activo?.nombre ?? "Hermes"} />
      </>
    );
  }
  return <Escribir onTranscripcion={onTranscripcion} />;
}

/** El dictado en curso. `onEnviar` lo manda a otro lado que la conversación (una spec). */
export function DictadoActivo({ nombre, onEnviar }: { nombre: string; onEnviar?: (text: string) => boolean | void }) {
  const d = useDictation();
  return d.estado === "oyendo" || d.estado === "pausa" ? <Dictando nombre={nombre} /> : <Revisar nombre={nombre} onEnviar={onEnviar} />;
}

function Escribir({ onTranscripcion }: { onTranscripcion: (text: string) => void }) {
  const f = useFrentes();
  const d = useDictation();
  const ref = useRef<HTMLTextAreaElement>(null);
  const id = f.active?.id ?? "";
  const text = f.borradores[id] ?? "";
  const busy = !!f.turno && !f.turno.error;
  const nombre = f.active?.nombre ?? "Hermes";
  const juntas = useJuntas();
  const voz = useVoiceConnect();
  const enLlamada = voz.connected || voz.connecting;
  // La voz arranca sabiendo de qué frente se habla.
  const scopePrompt = f.active?.proyectos.length
    ? `El usuario está en el frente "${nombre}". Sus proyectos: ${f.active.proyectos.map((p) => `${p.name} (${p.slug})`).join(", ")}. Todo es sobre este frente salvo que nombre otro.`
    : undefined;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text, id]);
  useEffect(() => {
    if (window.matchMedia("(min-width: 900px)").matches) ref.current?.focus();
  }, [id]);

  const archivos = useRef<HTMLInputElement>(null);
  const bandeja = f.adjuntos[id] ?? [];
  const subiendo = bandeja.some((a) => a.estado === "subiendo");
  const hayAlgo = !!text.trim() || bandeja.length > 0;
  const puede = !subiendo && (!!text.trim() || bandeja.some((a) => a.subido));
  const send = () => {
    if (f.send(text)) f.setBorrador(id, "");
  };

  return (
    <div>
      <Cola />
      {f.fallos[id] && <Aviso tone="red">No salió el mensaje. {f.fallos[id]}</Aviso>}
      {d.pendiente && (
        <Aviso>
          <span className="min-w-0 flex-1">Quedó un dictado sin enviar, de {reloj(d.pendiente.segundos)}.</span>
          <Button onClick={() => void d.recuperar()}>Recuperar</Button>
          <Button variant="ghost" onClick={d.descartar}>
            Descartar
          </Button>
        </Aviso>
      )}
      {d.error && <Aviso tone="red">{d.error}</Aviso>}
      {parecida(text) && (
        <Aviso>
          <span className="min-w-0 flex-1">Parece la transcripción de una junta.</span>
          <Button
            onClick={() => {
              onTranscripcion(text);
              f.setBorrador(id, "");
            }}
          >
            Procesar como junta
          </Button>
        </Aviso>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className={CAMPO}
      >
        <Bandeja frente={id} />
        <div className="flex items-end gap-1.5">
          <Menu
            etiqueta="Agregar"
            boton={<Icon name="mas" size={20} />}
            clase={SUAVE}
            opciones={[
              juntas.enVivo
                ? { id: "empezar", texto: "Ir a la junta en vivo", onClick: () => juntas.empezar() }
                : { id: "empezar", texto: "Empezar junta", nota: "Hermes escucha y te ayuda en vivo", onClick: () => juntas.empezar(true) },
              { id: "archivos", texto: "Imágenes o archivos", nota: "También puedes pegarlos o arrastrarlos", onClick: () => archivos.current?.click() },
              { id: "junta", texto: "Una junta que ya pasó", nota: "Su audio o su transcripción", onClick: () => onTranscripcion("") },
            ]}
          />
          <input
            ref={archivos}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              f.adjuntar(id, [...(e.target.files ?? [])]);
              e.target.value = ""; // elegir el mismo archivo otra vez también cuenta
              ref.current?.focus();
            }}
          />
          <textarea
            ref={ref}
            data-compositor
            rows={1}
            value={text}
            aria-label={`Mensaje para ${nombre}`}
            onChange={(e) => f.setBorrador(id, e.target.value)}
            onPaste={(e) => {
              // Word y Excel copian texto Y una imagen de él: ahí vale el texto.
              if (!e.clipboardData.files.length || e.clipboardData.getData("text/plain").trim()) return;
              e.preventDefault();
              f.adjuntar(id, [...e.clipboardData.files]);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
              // Como en la terminal: ↑ trae lo último que escribiste, para corregirlo.
              if (e.key === "ArrowUp" && !text) {
                const ultimo = f.messages?.findLast((m) => m.role === "user" && m.content)?.content;
                if (ultimo) (e.preventDefault(), f.setBorrador(id, ultimo));
              }
            }}
            placeholder={busy ? "Escribe lo que sigue" : `Escribe a ${nombre}`}
            className="max-h-[200px] min-w-0 flex-1 resize-none self-center bg-transparent px-1.5 py-1 text-md leading-relaxed text-text outline-none placeholder:text-text-faint"
          />
          <button type="button" onClick={() => void d.empezar()} disabled={!!d.bloqueado} aria-label="Dictar" title={d.bloqueado ?? "Dictar (⌥ Espacio)"} className={SUAVE}>
            <Icon name="mic" size={18} />
          </button>
          {busy && (
            <button type="button" onClick={f.stop} aria-label="Detener la respuesta" title="Detener la respuesta" className={hayAlgo ? SUAVE : FUERTE}>
              <Icon name="parar" size={20} />
            </button>
          )}
          {busy && !hayAlgo ? null: hayAlgo || !voz.configured ? (
            <button type="submit" disabled={!puede} aria-label={busy ? "Poner en cola" : "Enviar"} title={subiendo ? "Espera a que suban los archivos" : busy ? "Poner en cola (Enter)" : "Enviar (Enter)"} className={FUERTE}>
              <Icon name="enviar" size={18} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => (enLlamada ? void voz.disconnect() : void voz.connect(scopePrompt ? { scopePrompt } : undefined))}
              disabled={!enLlamada && !!d.bloqueado}
              aria-label={enLlamada ? "Terminar la conversación de voz" : "Conversar por voz"}
              title={enLlamada ? "Terminar la conversación de voz" : "Conversar por voz"}
              className={enLlamada ? `${REDONDO} bg-red text-white hover:opacity-90` : FUERTE}
            >
              <Icon name={enLlamada ? "cerrar" : "onda"} size={20} />
            </button>
          )}
        </div>
      </form>
      <div className="mt-1 flex min-h-8 items-center justify-end gap-3 px-2">
        {d.bloqueado && <p className="min-w-0 flex-1 text-xs text-text-dim">{d.bloqueado}</p>}
        {id && <Modelo frente={id} />}
      </div>
      {voz.error && <p role="alert" className="mt-2 px-4 text-xs text-red">{voz.error}</p>}
    </div>
  );
}

/** Con qué modelo contesta este agente. Se puede cambiar a mitad de la conversación. */
function Modelo({ frente }: { frente: string }) {
  const f = useFrentes();
  const [m, setM] = useState<ModelosChat | null>(null);
  useEffect(() => {
    getModelos().then(setM, () => undefined); // sin lista no hay nada que elegir
  }, []);
  if (!m) return null;
  const actual = m.opciones.find((o) => o.id === f.modelos[frente]);
  return (
    <Menu
      etiqueta={`Modelo: ${actual?.label ?? `automático, ${m.auto}`}`}
      lado="derecha"
      clase="flex h-8 cursor-pointer items-center gap-1 rounded-sm px-2 text-sm text-text-dim transition-colors hover:bg-hover hover:text-text"
      boton={
        <>
          {actual?.label ?? m.auto}
          <Icon name="abajo" size={14} />
        </>
      }
      opciones={[
        { id: "auto", texto: "Automático", nota: `Hoy es ${m.auto}`, elegida: !actual, onClick: () => f.setModelo(frente, null) },
        ...m.opciones.map((o) => ({ id: o.id, texto: o.label, nota: o.note, elegida: o.id === actual?.id, onClick: () => f.setModelo(frente, o.id) })),
      ]}
    />
  );
}

function Aviso({ tone = "neutro", children }: { tone?: "neutro" | "red" | "amber"; children: React.ReactNode }) {
  return (
    <div role="status" className="mb-2 flex flex-wrap items-center gap-2 px-1 text-sm text-text-dim">
      {tone !== "neutro" && <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${tone === "red" ? "bg-red" : "bg-amber"}`} />}
      {children}
    </div>
  );
}

/** Volumen real del micrófono. Se dibuja por cuadro sin volver a renderizar React. */
function Onda({ quieta }: { quieta: boolean }) {
  const d = useDictation();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (quieta) return;
    let raf = 0;
    const draw = () => {
      const bars = ref.current?.children;
      const lv = d.niveles.current;
      if (bars) for (let i = 0; i < bars.length; i++) (bars[i] as HTMLElement).style.transform = `scaleY(${Math.max(0.08, lv[lv.length - bars.length + i] ?? 0)})`;
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [quieta, d.niveles]);
  return (
    <div ref={ref} aria-hidden className="flex h-8 min-w-0 flex-1 items-center gap-[3px] overflow-hidden">
      {Array.from({ length: 48 }, (_, i) => (
        <span key={i} className={`h-full w-[3px] shrink-0 scale-y-[0.08] rounded-full ${quieta ? "bg-text-faint" : "bg-accent"}`} />
      ))}
    </div>
  );
}

function Dictando({ nombre }: { nombre: string }) {
  const d = useDictation();
  const pausa = d.estado === "pausa";
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [d.vivo, d.interino]);
  return (
    <section aria-label={`Dictando a ${nombre}`} className={CAMPO}>
      <div ref={box} aria-live="off" className="max-h-[34vh] overflow-y-auto px-4 pt-3 pb-3 text-lg leading-relaxed text-text">
        {d.vivo} <span className="text-text-faint">{d.interino}</span>
        {!d.vivo && !d.interino && !d.mudo && (
          <span className="text-text-faint">{d.enVivo ? "Habla con calma. Callarte no lo corta." : "Te estoy grabando. El texto aparece al terminar."}</span>
        )}
        {d.mudo && !pausa && (
          <span role="alert" className="mt-1 block text-sm text-amber">
            No entra sonido{d.micro ? ` por «${d.micro}»` : ""}. Revisa qué micrófono está usando el navegador.
          </span>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={d.cancelar} aria-label="Cancelar el dictado" title="Cancelar (Esc)" className={SUAVE}>
          <Icon name="cerrar" size={18} />
        </button>
        <span className="mx-2 flex min-w-0 flex-1 justify-end">
          <Onda quieta={pausa} />
        </span>
        <span className="mr-1.5 shrink-0 text-sm text-text-dim tabular-nums">
          <span className="sr-only">{pausa ? "En pausa, " : "Grabando, "}</span>
          {reloj(d.segundos)}
        </span>
        <button type="button" onClick={pausa ? d.seguir : d.pausar} aria-label={pausa ? "Seguir" : "Pausar"} title={pausa ? "Seguir" : "Pausar"} className={SUAVE}>
          <Icon name={pausa ? "seguir" : "pausa"} size={18} />
        </button>
        <button type="button" onClick={() => void d.terminar()} aria-label="Listo" title="Listo (⌥ Espacio)" className={FUERTE}>
          <Icon name="bien" size={18} />
        </button>
      </div>
    </section>
  );
}

function Revisar({ nombre, onEnviar }: { nombre: string; onEnviar?: (text: string) => boolean | void }) {
  const d = useDictation();
  const f = useFrentes();
  const [literal, setLiteral] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const espera = d.estado === "terminando";
  const busy = respondiendo(f.turnos[d.frente ?? ""]);
  const subiendo = !onEnviar && (f.adjuntos[d.frente ?? ""] ?? []).some((a) => a.estado === "subiendo");
  const text = literal ? d.literal : d.texto;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 320)}px`;
  }, [text]);
  useEffect(() => ref.current?.focus(), []);
  const send = () => {
    if (onEnviar) {
      if (!text.trim() || espera) return;
      // false = no salió: lo dicho no se borra.
      return onEnviar(text) === false ? undefined : d.enviado();
    }
    // Se le envía a quien se le dictó, aunque ahora esté abierto otro agente.
    const to = d.frente ?? undefined;
    if (!text.trim() || espera || !f.send(text, to)) return;
    if (to) f.open(to);
    d.enviado();
  };
  return (
    <section aria-label="Revisar el dictado" className={CAMPO}>
      <div className="flex items-center gap-3 px-4 pt-2.5">
        <span role="status" className="text-sm text-text-dim">
          {espera ? <span className="pulse-dot">Pasando la grabación a texto…</span> : onEnviar ? "Revisa el cambio" : `Para ${nombre}`}
        </span>
        <span className="flex-1" />
        {!espera && d.literal && d.literal !== d.texto && (
          <button type="button" onClick={() => setLiteral((v) => !v)} className="cursor-pointer text-sm text-accent hover:underline">
            {literal ? "Ver el texto ordenado" : "Ver lo que dije tal cual"}
          </button>
        )}
      </div>
      <textarea
        ref={ref}
        value={text}
        readOnly={literal}
        aria-label="Texto del dictado"
        onChange={(e) => d.setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            send();
          }
        }}
        className="mt-1 mb-2 block max-h-[320px] w-full resize-none bg-transparent px-4 text-md leading-relaxed text-text outline-none"
      />
      {!literal && d.correcciones.length > 0 && (
        <ul aria-label="Palabras corregidas" className="mb-3 flex flex-wrap gap-2 px-4">
          {d.correcciones.map((c) => (
            <li key={`${c.de}-${c.a}`} className="flex h-9 items-center gap-2 rounded-sm border border-line pr-1 pl-3 text-sm text-text-dim">
              <span>
                <s>{c.de}</s> <span className="text-text">{c.a}</span>
              </span>
              <button type="button" onClick={() => d.devolver(c)} className="h-7 cursor-pointer rounded-xs px-2 text-xs text-accent hover:bg-hover">
                Devolver
              </button>
            </li>
          ))}
        </ul>
      )}
      {(d.aviso || d.error) && (
        <div className="px-3">
          {d.aviso && <Aviso tone="amber">{d.aviso}</Aviso>}
          {d.error && (
            <Aviso tone="red">
              <span>{d.error}</span>
              <button type="button" onClick={() => void d.recuperar()} className="cursor-pointer text-accent hover:underline">
                Reintentar
              </button>
            </Aviso>
          )}
        </div>
      )}
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={d.descartar} aria-label="Descartar" title="Descartar" className={SUAVE}>
          <Icon name="cerrar" size={18} />
        </button>
        <span className="flex-1" />
        <button type="button" onClick={() => void d.empezar(true)} disabled={espera || literal || !!d.bloqueado} aria-label="Seguir dictando" title="Seguir dictando (⌥ Espacio)" className={SUAVE}>
          <Icon name="mic" size={18} />
        </button>
        <button
          type="button"
          onClick={send}
          disabled={espera || subiendo || !text.trim()}
          aria-label={onEnviar ? "Pedir este cambio" : `Enviar a ${nombre}`}
          title={onEnviar ? "Pedir este cambio (⌘ Enter)" : busy ? "Poner en cola (⌘ Enter)" : `Enviar a ${nombre} (⌘ Enter)`}
          className={FUERTE}
        >
          <Icon name="enviar" size={18} />
        </button>
      </div>
      <p className="sr-only">{plural(d.correcciones.length, "palabra corregida", "palabras corregidas")}</p>
    </section>
  );
}
