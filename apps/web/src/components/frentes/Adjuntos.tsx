"use client";

// Los archivos de un mensaje: en la bandeja mientras se escribe y en la
// conversación ya enviados.

import type { Adjunto } from "@hermes/shared";
import { urlAdjunto } from "@/lib/frentes-api";
import { useFrentes, type AdjuntoLocal } from "@/state/FrentesProvider";
import { Icon } from "./Icon";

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
  return (["imagen", "documento"] as const).map((tipo) => {
    const suyos = lista.filter((a) => a.tipo === tipo);
    return suyos.length > 0 && <Fila key={tipo} frente={frente} lista={suyos} etiqueta={tipo === "imagen" ? "Imágenes adjuntas" : "Documentos adjuntos"} />;
  });
}

function Fila({ frente, lista, etiqueta }: { frente: string; lista: Adjunto[]; etiqueta: string }) {
  return (
    <ul aria-label={etiqueta} className="ml-auto flex max-w-[85%] flex-wrap justify-end gap-2">
      {lista.map((a) => (
        <li key={a.id} className="min-w-0">
          <a
            href={urlAdjunto(frente, a.id)}
            target="_blank"
            rel="noreferrer"
            title={a.nombre}
            className={`block overflow-hidden rounded-lg border border-line-2 bg-panel-2 transition-opacity hover:opacity-90 ${a.tipo === "imagen" ? "" : "max-w-[280px] px-4 py-2.5"}`}
          >
            {a.tipo === "imagen" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={urlAdjunto(frente, a.id)} alt={a.nombre} loading="lazy" className="max-h-60 min-h-16 max-w-full object-contain" />
            ) : (
              <Ficha nombre={a.nombre} detalle={extension(a.nombre)} />
            )}
          </a>
        </li>
      ))}
    </ul>
  );
}
