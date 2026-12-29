"use client";

// Una imagen de la conversación en grande, como un modal, y qué hacer con ella.
// Cada cambio sale como un mensaje normal: queda en la conversación con su resultado.

import { useEffect, useRef, useState } from "react";
import type { Adjunto } from "@hermes/shared";
import { urlAdjunto, urlDescarga } from "@/lib/frentes-api";
import { useDictation } from "@/state/DictationProvider";
import { useFrentes } from "@/state/FrentesProvider";
import { Bandeja } from "./Adjuntos";
import { DictadoActivo } from "./Compositor";
import { Icon } from "./Icon";
import { Menu } from "./Menu";

const PILDORA = "flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full bg-panel-2 px-3.5 text-sm text-text transition-colors hover:bg-[#2c2d33] disabled:cursor-default disabled:opacity-40";
const REDONDA = `${PILDORA} w-10 px-0!`;
const ACCION = "flex h-10 cursor-pointer items-center gap-2 rounded-md px-3 text-sm text-text transition-colors hover:bg-selected aria-pressed:bg-selected max-[599px]:px-2.5";
const FORMATOS = [
  { f: "1:1", nombre: "Cuadrada" },
  { f: "4:5", nombre: "Publicación" },
  { f: "9:16", nombre: "Historia" },
  { f: "16:9", nombre: "Horizontal" },
];
const ZOOM = [
  { id: "ajustado", texto: "Ajustado", v: 0 },
  { id: "50", texto: "50 %", v: 0.5 },
  { id: "100", texto: "100 %", v: 1 },
  { id: "200", texto: "200 %", v: 2 },
];

type Punto = { x: number; y: number };

export function Visor({ frente, lista, desde, cerrar }: { frente: string; lista: Adjunto[]; desde: Adjunto; cerrar: () => void }) {
  const f = useFrentes();
  const d = useDictation();
  const ref = useRef<HTMLDialogElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const archivos = useRef<HTMLInputElement>(null);
  // Todas las de la conversación, una vez cada una (al editarla se vuelve a adjuntar); si esta aún no está guardada, las de su mensaje.
  const todas = (f.messages ?? []).flatMap((m) => m.adjuntos ?? []).filter((x, n, l) => x.tipo === "imagen" && l.findIndex((y) => y.id === x.id) === n);
  const imagenes = todas.some((x) => x.id === desde.id) ? todas : lista.filter((x) => x.tipo === "imagen");
  const [a, setA] = useState(desde);
  const i = Math.max(0, imagenes.findIndex((x) => x.id === a.id));
  const [zoom, setZoom] = useState(0);
  const [ancho, setAncho] = useState(a.ancho ?? 0);
  const [texto, setTexto] = useState("");
  const [marcando, setMarcando] = useState(false);
  const [punto, setPunto] = useState<Punto | null>(null);
  const [aviso, setAviso] = useState("");
  const [comparte, setComparte] = useState(false);

  useEffect(() => {
    ref.current?.showModal();
    campo.current?.focus();
    // El navegador no siempre deja compartir archivos (la app de Mac no): ahí se copia.
    setComparte(!!navigator.canShare?.({ files: [new File([""], "a.png", { type: "image/png" })] }));
  }, []);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(""), 3_000);
    return () => clearTimeout(t);
  }, [aviso]);

  const ver = (x: Adjunto) => {
    setA(x);
    setAncho(x.ancho ?? 0);
    setZoom(0);
    setPunto(null);
    setMarcando(false);
  };
  const mover = (n: number) => ver(imagenes[(i + n + imagenes.length) % imagenes.length]);
  const pedir = (t: string): boolean => {
    const donde = punto ? `\n\n(Marqué un punto en la imagen: a ${punto.x} % desde la izquierda y ${punto.y} % desde arriba. Mira qué hay ahí.)` : "";
    const salio = f.send(t.trim() + donde, frente, [a]);
    if (salio) ref.current?.close();
    else setAviso("Espera a que suban los archivos.");
    return salio;
  };
  const marcar = (t = "") => {
    setMarcando(true);
    if (t) setTexto((v) => v || t);
  };
  const copiar = async () => {
    try {
      const png = fetch(urlAdjunto(frente, a.id))
        .then((r) => r.blob())
        .then(async (b) => {
          if (b.type === "image/png") return b;
          const bmp = await createImageBitmap(b);
          const c = new OffscreenCanvas(bmp.width, bmp.height);
          c.getContext("2d")!.drawImage(bmp, 0, 0);
          return c.convertToBlob({ type: "image/png" });
        });
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      setAviso("Imagen copiada.");
    } catch {
      setAviso("No se pudo copiar. Descárgala.");
    }
  };
  const compartir = async () => {
    try {
      const b = await (await fetch(urlAdjunto(frente, a.id))).blob();
      await navigator.share({ files: [new File([b], a.nombre, { type: b.type })] });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setAviso("No se pudo compartir. Descárgala.");
    }
  };
  const dictando = d.estado !== "nada" && !d.spec;

  return (
    <dialog
      ref={ref}
      aria-label={a.nombre}
      onClose={cerrar}
      onCancel={(e) => {
        // Esc sale primero de marcar; el siguiente cierra.
        if (e.target !== e.currentTarget || !marcando) return;
        e.preventDefault();
        setMarcando(false);
      }}
      onKeyDown={(e) => {
        if (texto || imagenes.length < 2 || (e.key !== "ArrowLeft" && e.key !== "ArrowRight") || (e.target as HTMLElement).closest("[role=menu]")) return;
        e.preventDefault();
        mover(e.key === "ArrowLeft" ? -1 : 1);
      }}
      className="siempre-oscuro m-0 h-dvh max-h-none w-dvw max-w-none bg-black/90 p-0 text-text backdrop-blur-2xl backdrop:bg-transparent"
    >
      <div className="flex h-full flex-col items-center gap-3 px-3 pt-3 pb-5">
        <header className="flex w-full items-center gap-2">
          {imagenes.length > 1 ? (
            <Menu
              etiqueta="Imágenes de la conversación"
              abre="abajo"
              clase={PILDORA}
              boton={
                <>
                  <Icon name="imagen" size={18} />
                  <span className="tabular-nums" aria-live="polite">Imagen {i + 1} de {imagenes.length}</span>
                  <Icon name="abajo" size={14} />
                </>
              }
              opciones={imagenes.map((x, n) => ({ id: x.id, texto: `${n + 1}. ${x.nombre}`, elegida: x.id === a.id, onClick: () => ver(x) }))}
            />
          ) : (
            <span className={`${PILDORA} cursor-default! hover:bg-panel-2!`}>
              <Icon name="imagen" size={18} />
              Imagen
            </span>
          )}
          <span className="flex-1" />
          <Menu
            etiqueta="Tamaño en pantalla"
            abre="abajo"
            lado="derecha"
            clase={`${PILDORA} max-[599px]:hidden`}
            boton={
              <>
                {ZOOM.find((z) => z.v === zoom)?.texto}
                <Icon name="abajo" size={14} />
              </>
            }
            opciones={ZOOM.map((z) => ({ id: z.id, texto: z.texto, elegida: z.v === zoom, onClick: () => setZoom(z.v) }))}
          />
          <a href={urlDescarga(frente, a.id)} aria-label={`Descargar ${a.nombre}`} title="Descargar" className={REDONDA}>
            <Icon name="descargar" size={18} />
          </a>
          <button type="button" onClick={() => void (comparte ? compartir() : copiar())} className={PILDORA}>
            <Icon name={comparte ? "compartir" : "copiar"} size={18} />
            <span className="max-[599px]:sr-only">{comparte ? "Compartir" : "Copiar"}</span>
          </button>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Cerrar" title="Cerrar (Esc)" className={REDONDA}>
            <Icon name="cerrar" size={18} />
          </button>
        </header>

        <div className="relative min-h-0 w-full flex-1">
          <div className={`flex h-full w-full ${zoom ? "overflow-auto" : "overflow-hidden"}`} style={{ containerType: "size" }} onClick={(e) => e.target === e.currentTarget && !marcando && ref.current?.close()}>
            <div className="relative m-auto shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={urlAdjunto(frente, a.id)}
                alt={a.nombre}
                onLoad={(e) => setAncho(e.currentTarget.naturalWidth)}
                onClick={(e) => {
                  if (!marcando) return;
                  const r = e.currentTarget.getBoundingClientRect();
                  setPunto({ x: Math.round(((e.clientX - r.left) / r.width) * 100), y: Math.round(((e.clientY - r.top) / r.height) * 100) });
                  setMarcando(false);
                  campo.current?.focus();
                }}
                className={`block rounded-xl ${a.mime === "image/png" ? "cuadros-transparente" : ""} ${marcando ? "cursor-crosshair" : ""}`}
                style={zoom ? { width: ancho * zoom, maxWidth: "none" } : { maxWidth: "100cqw", maxHeight: "100cqh" }}
              />
              {punto && (
                <button
                  type="button"
                  onClick={() => setPunto(null)}
                  aria-label="Quitar la marca"
                  title="Quitar la marca"
                  className="absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full border-2 border-white bg-accent-solid shadow-[0_0_0_2px_rgb(0_0_0/0.5)]"
                  style={{ left: `${punto.x}%`, top: `${punto.y}%` }}
                />
              )}
            </div>
          </div>
          {imagenes.length > 1 && (
            <>
              <button type="button" onClick={() => mover(-1)} aria-label="Imagen anterior" title="Anterior (←)" className={`${REDONDA} absolute top-1/2 left-0 -translate-y-1/2`}>
                <Icon name="volver" size={18} />
              </button>
              <button type="button" onClick={() => mover(1)} aria-label="Imagen siguiente" title="Siguiente (→)" className={`${REDONDA} absolute top-1/2 right-0 -translate-y-1/2`}>
                <Icon name="sigue" size={18} />
              </button>
            </>
          )}
          {(marcando || aviso) && (
            <p role="status" className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-panel-2 px-4 py-2 text-sm whitespace-nowrap text-text">
              {aviso || "Haz clic en la parte que quieres señalar"}
            </p>
          )}
        </div>

        <div role="group" aria-label="Cambios rápidos" className="flex max-w-full flex-wrap justify-center rounded-lg bg-panel-2 p-1">
          <button type="button" className={ACCION} onClick={() => campo.current?.focus()}>
            <Icon name="lapiz" size={18} />
            Editar
          </button>
          <button type="button" className={ACCION} aria-pressed={marcando} onClick={() => marcar()}>
            <Icon name="comentar" size={18} />
            Comentar
          </button>
          <button type="button" className={ACCION} onClick={() => pedir("Quítale el fondo a esta imagen y déjalo transparente.")}>
            <Icon name="fondo" size={18} />
            Quitar fondo
          </button>
          <button type="button" className={ACCION} onClick={() => marcar("Borra lo que marqué y deja el resto igual.")}>
            <Icon name="borrador" size={18} />
            Borrar
          </button>
          <Menu
            etiqueta="Redimensionar"
            lado="derecha"
            clase={ACCION}
            boton={
              <>
                <Icon name="tamano" size={18} />
                Redimensionar
              </>
            }
            opciones={FORMATOS.map((x) => ({ id: x.f, texto: x.nombre, nota: x.f, onClick: () => void pedir(`Pasa esta imagen a formato ${x.f}. Completa lo que falte y no cambies lo demás.`) }))}
          />
        </div>

        <div className="w-full max-w-[768px]">
          {dictando ? (
            <DictadoActivo nombre="esta imagen" onEnviar={pedir} />
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (texto.trim()) pedir(texto);
              }}
              className="rounded-[26px] bg-panel-2 p-[7px] outline-1 outline-transparent transition-colors focus-within:outline-line-3"
            >
              <Bandeja frente={frente} />
              <div className="flex items-end gap-1.5">
                <button type="button" onClick={() => archivos.current?.click()} aria-label="Agregar otra imagen de referencia" title="Agregar otra imagen de referencia" className={`${REDONDA} bg-transparent!`}>
                  <Icon name="mas" size={20} />
                </button>
                <input
                  ref={archivos}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(e) => {
                    f.adjuntar(frente, [...(e.target.files ?? [])]);
                    e.target.value = "";
                    campo.current?.focus();
                  }}
                />
                <textarea
                  ref={campo}
                  rows={1}
                  value={texto}
                  aria-label="Describe los cambios"
                  placeholder={punto ? "Qué cambio en lo que marcaste" : "Describe los cambios"}
                  onChange={(e) => {
                    setTexto(e.target.value);
                    e.target.style.height = "auto";
                    e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                    e.preventDefault();
                    if (texto.trim()) pedir(texto);
                  }}
                  className="max-h-[140px] min-w-0 flex-1 resize-none self-center bg-transparent py-1 text-md leading-relaxed text-text outline-none placeholder:text-text-dim"
                />
                <button type="button" onClick={() => void d.empezar()} disabled={!!d.bloqueado} aria-label="Dictar el cambio" title={d.bloqueado ?? "Dictar (⌥ Espacio)"} className={`${REDONDA} bg-transparent!`}>
                  <Icon name="mic" size={18} />
                </button>
                <button type="submit" disabled={!texto.trim()} aria-label="Enviar el cambio" title="Enviar (Enter)" className={`${REDONDA} bg-accent-solid! text-on-accent!`}>
                  <Icon name="enviar" size={18} />
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </dialog>
  );
}
