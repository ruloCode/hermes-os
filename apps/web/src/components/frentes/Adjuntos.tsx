"use client";

// Los archivos de un mensaje: en la bandeja mientras se escribe y en la
// conversación ya enviados.

import { useEffect, useState } from "react";
import type { Adjunto, Creando as Que } from "@hermes/shared";
import { urlAdjunto, urlDescarga } from "@/lib/frentes-api";
import { useFrentes, type AdjuntoLocal } from "@/state/FrentesProvider";
import { Icon } from "./Icon";
import { Visor } from "./Visor";

const CAJA = "block overflow-hidden rounded-lg border border-line-2 bg-panel-2 transition-opacity hover:opacity-90";
/** Botones encima de una imagen: el fondo oscuro se lee sobre cualquier foto. */
const SOBRE = "absolute bottom-3 flex h-10 cursor-pointer items-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80";
const extension = (n: string) => (n.includes(".") ? (n.split(".").pop() ?? "").toUpperCase().slice(0, 5) : "TXT");

function Ficha({ nombre, detalle, rojo }: { nombre: string; detalle: string; rojo?: boolean }) {
  return (
    <span className="flex min-w-0 flex-col justify-center gap-0.5">
      <span className="truncate text-sm text-text">{nombre}</span>
      <span className={`text-xs ${rojo ? "text-red" : "text-text-dim"}`}>{detalle}</span>
    </span>
  );
}

/** Lo que va a salir con el próximo mensaje a `frente`. */
export function Bandeja({ frente }: { frente: string }) {
  const f = useFrentes();
  const lista = f.adjuntos[frente] ?? [];
  if (!lista.length) return null;
  return (
    <ul aria-label="Archivos adjuntos" className="flex gap-2 overflow-x-auto p-2 pb-1.5">
      {lista.map((a) => (
        <Pendiente key={a.key} a={a} quitar={() => f.quitarAdjunto(frente, a.key)} />
      ))}
    </ul>
  );
}

function Pendiente({ a, quitar }: { a: AdjuntoLocal; quitar: () => void }) {
  const imagen = a.preview && a.estado !== "error";
  return (
    <li className={`relative h-16 shrink-0 overflow-hidden rounded-md border border-line-2 bg-panel-2 ${imagen ? "w-24" : "flex max-w-[280px] min-w-[160px] pr-10 pl-3"}`}>
      {imagen ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={a.preview} alt={a.nombre} className={`h-full w-full object-cover transition-opacity ${a.estado === "subiendo" ? "opacity-40" : ""}`} />
      ) : (
        <Ficha nombre={a.nombre} rojo={a.estado === "error"} detalle={a.estado === "error" ? (a.error ?? "No se pudo subir.") : a.estado === "subiendo" ? "Subiendo…" : extension(a.nombre)} />
      )}
      {a.estado === "subiendo" && <span role="status" className="sr-only">Subiendo {a.nombre}</span>}
      <button
        type="button"
        onClick={quitar}
        aria-label={`Quitar ${a.nombre}`}
        title="Quitar"
        className="absolute top-1 right-1 grid h-7 w-7 cursor-pointer place-items-center rounded-full border border-line-2 bg-panel text-text hover:bg-panel-2"
      >
        <Icon name="cerrar" size={14} />
      </button>
    </li>
  );
}

/** Los de un mensaje ya enviado: las imágenes en una fila y los documentos en otra. */
export function Enviados({ frente, lista }: { frente: string; lista: Adjunto[] }) {
  return (["imagen", "video", "documento"] as const).map((tipo) => {
    const suyos = lista.filter((a) => a.tipo === tipo);
    return suyos.length > 0 && <Fila key={tipo} frente={frente} lista={suyos} etiqueta={tipo === "imagen" ? "Imágenes adjuntas" : "Documentos adjuntos"} />;
  });
}

/** Las que hizo el agente, debajo de su respuesta y más grandes: son el resultado. */
export const Creadas = ({ frente, lista }: { frente: string; lista: Adjunto[] }) => <Fila frente={frente} lista={lista} etiqueta="Imágenes creadas" suyas />;

function Fila({ frente, lista, etiqueta, suyas }: { frente: string; lista: Adjunto[]; etiqueta: string; suyas?: boolean }) {
  const [ver, setVer] = useState<Adjunto | null>(null);
  const alto = suyas ? (lista.length > 1 ? 288 : 480) : 240;
  return (
    <ul aria-label={etiqueta} className={`flex flex-wrap gap-2 ${suyas ? "" : "ml-auto max-w-[85%] justify-end"}`}>
      {lista.map((a) => (
        <li key={a.id} className={`relative min-w-0 ${a.tipo === "video" ? "w-full" : ""}`}>
          {a.tipo === "video" ? (
            <Video frente={frente} a={a} />
          ) : a.tipo === "imagen" ? (
            <>
              <button type="button" onClick={() => setVer(a)} title="Ver en grande" aria-label={`Ver ${a.nombre} en grande`} className={`${CAJA} cursor-zoom-in`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={urlAdjunto(frente, a.id)} alt={a.nombre} {...lugar(a, alto)} />
              </button>
              {suyas && (
                <>
                  <button type="button" onClick={() => setVer(a)} aria-label={`Editar ${a.nombre}`} className={`${SOBRE} left-3 px-4 text-sm font-medium`}>
                    Editar
                  </button>
                  <a href={urlDescarga(frente, a.id)} aria-label={`Descargar ${a.nombre}`} title="Descargar" className={`${SOBRE} right-3 grid w-10 place-items-center`}>
                    <Icon name="descargar" size={18} />
                  </a>
                </>
              )}
            </>
          ) : (
            <a href={urlAdjunto(frente, a.id)} target="_blank" rel="noreferrer" title={a.nombre} className={`${CAJA} max-w-[280px] px-4 py-2.5`}>
              <Ficha nombre={a.nombre} detalle={extension(a.nombre)} />
            </a>
          )}
        </li>
      ))}
      {ver !== null && <Visor frente={frente} lista={lista} desde={ver} cerrar={() => setVer(null)} />}
    </ul>
  );
}

/** Con su tamaño conocido ocupa su lugar antes de cargar: la conversación no salta. */
function lugar(a: Adjunto, alto: number): { className: string; style?: React.CSSProperties } {
  if (!a.ancho || !a.alto) return { className: "min-h-16 max-w-full object-contain", style: { maxHeight: alto } };
  const ancho = Math.round(Math.min(a.ancho, (alto * a.ancho) / a.alto));
  return { className: "block h-auto max-w-full", style: { width: ancho, aspectRatio: `${a.ancho} / ${a.alto}` } };
}

/** No arranca solo ni se baja hasta darle play. */
function Video({ frente, a }: { frente: string; a: Adjunto }) {
  const [falla, setFalla] = useState(false);
  return (
    <figure className="m-0">
      {falla ? (
        <p className="rounded-lg border border-line-2 bg-panel-2 px-4 py-6 text-sm text-text">Este video no se puede reproducir aquí. Descárgalo para verlo.</p>
      ) : (
        <video controls playsInline preload="metadata" {...{ loading: "lazy" }} src={urlAdjunto(frente, a.id)} aria-label={a.nombre} onError={() => setFalla(true)} className="block max-h-[480px] min-h-40 max-w-full rounded-lg border border-line-2 bg-black" />
      )}
      <figcaption className="mt-1 flex min-h-9 items-center gap-2 text-sm text-text-dim">
        <span className="min-w-0 truncate">{a.nombre}</span>
        <a href={urlDescarga(frente, a.id)} aria-label={`Descargar ${a.nombre}`} title="Descargar" className="grid h-9 w-9 shrink-0 place-items-center rounded-sm transition-colors hover:bg-hover hover:text-text">
          <Icon name="descargar" size={16} />
        </a>
      </figcaption>
    </figure>
  );
}

/** El lugar de la imagen mientras se hace, con su forma. fal no informa el avance: se muestra el tiempo, no un porcentaje. */
export function Creando({ que }: { que: Que }) {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setS(Math.max(0, Math.round((Date.now() - Date.parse(que.ts)) / 1000))), 1_000);
    return () => clearInterval(t);
  }, [que.ts]);
  const [w, h] = que.formato.split(":").map(Number);
  const varias = que.cantidad > 1;
  return (
    <div role="status" aria-label={varias ? "Creando imágenes" : "Creando imagen"}>
      <p className="mb-2 text-sm text-text-dim">{varias ? `Creando ${que.cantidad} imágenes` : "Creando imagen"}</p>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: que.cantidad }, (_, i) => (
          <div key={i} style={{ aspectRatio: `${w} / ${h}`, height: `min(${varias ? 240 : 360}px, calc(80vw * ${h / w}))` }} className="puntos-creando relative max-w-full overflow-hidden rounded-lg border border-line-2">
            {i === que.cantidad - 1 && s > 0 && <span aria-hidden className="absolute right-3 bottom-3 rounded-full bg-panel-2 px-3 py-1 text-sm text-text tabular-nums">{s} s</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
