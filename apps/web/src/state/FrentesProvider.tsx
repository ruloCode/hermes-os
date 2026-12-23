"use client";

// Agentes por frente: cuál está abierto, qué panel se ve (conversación, ficha,
// specs) y su conversación. Un solo poll para la barra y para lo que esté abierto.
// Los turnos en curso viven aquí, no en la vista: cambiar de agente o de
// pantalla no corta una respuesta a medias.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Adjunto, ChatToolStep, FrenteMessage, FrenteResumen, FrenteSpec } from "@hermes/shared";
import { borrarAdjunto, getFrentes, getMessages, getSpecs, subirAdjunto } from "@/lib/frentes-api";
import { streamChat } from "@/lib/hermes";
import { useWorkspace } from "./WorkspaceContext";

export type FrentePanel = { view: "chat" } | { view: "ficha" } | { view: "specs"; id?: string };

/** El turno que se está respondiendo (todavía no está en lo guardado). */
export interface Turno {
  pregunta: string;
  adjuntos: Adjunto[];
  respuesta: string;
  pasos: ChatToolStep[];
  ts: string;
  error?: string;
  terminado: boolean;
}

/** Un archivo que todavía no se envía. Se sube al agregarlo, no al enviar. */
export interface AdjuntoLocal {
  key: string;
  nombre: string;
  /** Vista previa local, solo imágenes. */
  preview?: string;
  estado: "subiendo" | "listo" | "error";
  error?: string;
  subido?: Adjunto;
}

interface Frentes {
  list: FrenteResumen[];
  loaded: boolean;
  active: FrenteResumen | null;
  open: (id: string, panel?: FrentePanel) => void;
  panel: FrentePanel;
  setPanel: (p: FrentePanel) => void;
  /** null = todavía cargando. */
  messages: FrenteMessage[] | null;
  turno: Turno | null;
  /** Specs del agente abierto y las juntas que ya se convirtieron. */
  specs: FrenteSpec[];
  juntasHechas: string[];
  /** Envía el texto con los adjuntos listos (o los de `repetir`). false = hay una respuesta en curso o algo subiendo. */
  send: (text: string, to?: string, repetir?: Adjunto[]) => boolean;
  stop: () => void;
  refresh: () => void;
  borradores: Record<string, string>;
  setBorrador: (id: string, text: string) => void;
  adjuntos: Record<string, AdjuntoLocal[]>;
  adjuntar: (frente: string, files: File[]) => void;
  quitarAdjunto: (frente: string, key: string) => void;
  /** Modelo elegido por agente; sin entrada = automático. Se recuerda en este navegador. */
  modelos: Record<string, string>;
  setModelo: (frente: string, modelo: string | null) => void;
}

const Ctx = createContext<Frentes | null>(null);
const ACTIVE_KEY = "hermes_frente";
const MODELOS_KEY = "hermes_modelos";
/** Igual que ADJUNTOS_POR_MENSAJE en el agente. */
const MAX_ADJUNTOS = 10;
const POLL_MS = 15_000;

export function FrentesProvider({ children }: { children: React.ReactNode }) {
  const ws = useWorkspace();
  const [list, setList] = useState<FrenteResumen[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [panel, setPanel] = useState<FrentePanel>({ view: "chat" });
  const [byId, setById] = useState<Record<string, FrenteMessage[]>>({});
  const [specsDe, setSpecsDe] = useState<Record<string, { specs: FrenteSpec[]; juntas: string[] }>>({});
  const [turnos, setTurnos] = useState<Record<string, Turno>>({});
  const [borradores, setBorradores] = useState<Record<string, string>>({});
  const [adjuntos, setAdjuntos] = useState<Record<string, AdjuntoLocal[]>>({});
  const [modelos, setModelos] = useState<Record<string, string>>({});
  const aborts = useRef(new Map<string, AbortController>());
  const active = list.find((f) => f.id === activeId) ?? list[0] ?? null;
  const id = active?.id ?? null;
  const idRef = useRef(id);
  idRef.current = id;

  useEffect(() => {
    try {
      setActiveId(localStorage.getItem(ACTIVE_KEY));
      setModelos(JSON.parse(localStorage.getItem(MODELOS_KEY) ?? "{}") as Record<string, string>);
    } catch {
      /* sin storage */
    }
  }, []);

  const loadMessages = useCallback(async (frente: string) => {
    try {
      const [msgs, sp] = await Promise.all([getMessages(frente), getSpecs(frente).catch(() => null)]);
      setById((m) => ({ ...m, [frente]: msgs }));
      if (sp) setSpecsDe((m) => ({ ...m, [frente]: sp }));
      return true;
    } catch {
      return false; // el agente no responde: la barra ya lo dice
    }
  }, []);

  const refresh = useCallback(() => {
    void getFrentes()
      .then((l) => {
        setList(l);
        setLoaded(true);
      })
      .catch(() => undefined);
    if (idRef.current) void loadMessages(idRef.current);
  }, [loadMessages]);

  useEffect(() => {
    refresh();
    const t = setInterval(() => document.visibilityState === "visible" && refresh(), POLL_MS);
    const onShow = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [refresh]);

  useEffect(() => {
    if (id) void loadMessages(id);
  }, [id, loadMessages]);

  const { showPanel } = ws;
  const open = (next: string, p: FrentePanel = { view: "chat" }) => {
    setActiveId(next);
    setPanel(p);
    try {
      localStorage.setItem(ACTIVE_KEY, next);
    } catch {
      /* vale solo para esta vez */
    }
    showPanel("consola");
  };

  // «Enfoca X» por voz o ⌘K: abre el agente que lleva ese proyecto.
  const focus = ws.tab === "consola" ? ws.selectedProject : null;
  useEffect(() => {
    if (!focus || !list.length) return;
    const f = list.find((x) => x.proyectos.some((p) => p.slug === focus)) ?? list.find((x) => x.id === "hermes");
    if (f) {
      setActiveId(f.id);
      setPanel({ view: "chat" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, list.length]);

  const cambiarAdjuntos = (frente: string, fn: (l: AdjuntoLocal[]) => AdjuntoLocal[]) => setAdjuntos((all) => ({ ...all, [frente]: fn(all[frente] ?? []) }));
  const quitados = useRef(new Set<string>());

  const adjuntar = (frente: string, files: File[]) => {
    const libres = MAX_ADJUNTOS - (adjuntos[frente]?.length ?? 0);
    files.forEach((file, i) => {
      const key = crypto.randomUUID?.() ?? `${Date.now()}-${i}-${Math.random()}`;
      const base = { key, nombre: file.name || "imagen.png" };
      if (i >= libres) {
        // Uno solo lo dice: treinta avisos iguales no ayudan.
        if (i === Math.max(0, libres)) cambiarAdjuntos(frente, (l) => [...l, { ...base, estado: "error", error: `Máximo ${MAX_ADJUNTOS} por mensaje.` }]);
        return;
      }
      const preview = /^image\/(png|jpeg|gif|webp)$/.test(file.type) ? URL.createObjectURL(file) : undefined;
      cambiarAdjuntos(frente, (l) => [...l, { ...base, preview, estado: "subiendo" }]);
      const cambiar = (x: Partial<AdjuntoLocal>) => cambiarAdjuntos(frente, (l) => l.map((a) => (a.key === key ? { ...a, ...x } : a)));
      subirAdjunto(frente, file).then(
        (subido) => (quitados.current.has(key) ? void borrarAdjunto(frente, subido.id) : cambiar({ estado: "listo", subido })),
        (err: unknown) => cambiar({ estado: "error", error: err instanceof Error ? err.message : String(err) }),
      );
    });
  };

  const quitarAdjunto = (frente: string, key: string) => {
    const a = adjuntos[frente]?.find((x) => x.key === key);
    quitados.current.add(key);
    if (a?.preview) URL.revokeObjectURL(a.preview);
    if (a?.subido) void borrarAdjunto(frente, a.subido.id);
    cambiarAdjuntos(frente, (l) => l.filter((x) => x.key !== key));
  };

  const setModelo = (frente: string, modelo: string | null) => {
    const { [frente]: _antes, ...resto } = modelos;
    const next = modelo ? { ...resto, [frente]: modelo } : resto;
    setModelos(next);
    try {
      localStorage.setItem(MODELOS_KEY, JSON.stringify(next));
    } catch {
      /* vale solo para esta vez */
    }
  };

  const send = (text: string, to?: string, repetir?: Adjunto[]) => {
    const content = text.trim();
    const frente = to ?? id;
    if (!frente || aborts.current.has(frente)) return false;
    const bandeja = repetir ? [] : (adjuntos[frente] ?? []);
    if (bandeja.some((a) => a.estado === "subiendo")) return false;
    const van = repetir ?? bandeja.flatMap((a) => (a.subido ? [a.subido] : []));
    if (!content && !van.length) return false;
    // Los que fallaron se quedan en la bandeja: no salieron y hay que verlo.
    if (van.length && !repetir) {
      for (const a of bandeja) if (a.subido && a.preview) URL.revokeObjectURL(a.preview);
      cambiarAdjuntos(frente, (l) => l.filter((a) => !a.subido));
    }
    const abort = new AbortController();
    aborts.current.set(frente, abort);
    const patch = (fn: (t: Turno) => Turno) => setTurnos((all) => (all[frente] ? { ...all, [frente]: fn(all[frente]) } : all));
    setTurnos((all) => ({ ...all, [frente]: { pregunta: content, adjuntos: van, respuesta: "", pasos: [], ts: new Date().toISOString(), terminado: false } }));
    void (async () => {
      let failed = false;
      try {
        await streamChat([{ role: "user", content }], (d) => patch((t) => ({ ...t, respuesta: t.respuesta + d })), {
          front: frente,
          adjuntos: van.map((a) => a.id),
          modelo: modelos[frente],
          signal: abort.signal,
          onTool: (step) => patch((t) => ({ ...t, pasos: [...t.pasos, step] })),
        });
      } catch (err) {
        if (!abort.signal.aborted) {
          failed = true;
          patch((t) => ({ ...t, error: err instanceof Error ? err.message : String(err), terminado: true }));
        }
      }
      aborts.current.delete(frente);
      if (failed) return;
      patch((t) => ({ ...t, terminado: true }));
      // El turno local se retira cuando lo guardado ya lo trae.
      await new Promise((r) => setTimeout(r, 400));
      if ((await loadMessages(frente)) && !aborts.current.has(frente)) {
        setTurnos((all) => {
          const { [frente]: _done, ...rest } = all;
          return rest;
        });
      }
    })();
    return true;
  };

  const value = useMemo<Frentes>(
    () => ({
      list,
      loaded,
      active,
      open,
      panel,
      setPanel,
      messages: id ? (byId[id] ?? null) : null,
      turno: id ? (turnos[id] ?? null) : null,
      specs: (id && specsDe[id]?.specs) || [],
      juntasHechas: (id && specsDe[id]?.juntas) || [],
      send,
      stop: () => id && aborts.current.get(id)?.abort(),
      refresh,
      borradores,
      setBorrador: (fid, text) => setBorradores((b) => ({ ...b, [fid]: text })),
      adjuntos,
      adjuntar,
      quitarAdjunto,
      modelos,
      setModelo,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, loaded, active, panel, byId, specsDe, turnos, borradores, adjuntos, modelos, id, refresh, showPanel],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFrentes(): Frentes {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useFrentes requiere <FrentesProvider> en el árbol");
  return ctx;
}
