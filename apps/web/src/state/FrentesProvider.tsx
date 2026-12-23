"use client";

// Agentes por frente: cuál está abierto, qué panel se ve (conversación, ficha,
// specs) y su conversación. Un solo poll para la barra y para lo que esté abierto.
// Los turnos en curso viven aquí, no en la vista: cambiar de agente o de
// pantalla no corta una respuesta a medias.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ChatToolStep, FrenteMessage, FrenteResumen, FrenteSpec } from "@hermes/shared";
import { getFrentes, getMessages, getSpecs } from "@/lib/frentes-api";
import { streamChat } from "@/lib/hermes";
import { useWorkspace } from "./WorkspaceContext";

export type FrentePanel = { view: "chat" } | { view: "ficha" } | { view: "specs"; id?: string };

/** El turno que se está respondiendo (todavía no está en lo guardado). */
export interface Turno {
  pregunta: string;
  respuesta: string;
  pasos: ChatToolStep[];
  ts: string;
  error?: string;
  terminado: boolean;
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
  /** false = ya hay una respuesta en curso. */
  send: (text: string, to?: string) => boolean;
  stop: () => void;
  refresh: () => void;
  borradores: Record<string, string>;
  setBorrador: (id: string, text: string) => void;
}

const Ctx = createContext<Frentes | null>(null);
const ACTIVE_KEY = "hermes_frente";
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
  const aborts = useRef(new Map<string, AbortController>());
  const active = list.find((f) => f.id === activeId) ?? list[0] ?? null;
  const id = active?.id ?? null;
  const idRef = useRef(id);
  idRef.current = id;

  useEffect(() => {
    try {
      setActiveId(localStorage.getItem(ACTIVE_KEY));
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

  const send = (text: string, to?: string) => {
    const content = text.trim();
    const frente = to ?? id;
    if (!frente || !content || aborts.current.has(frente)) return false;
    const abort = new AbortController();
    aborts.current.set(frente, abort);
    const patch = (fn: (t: Turno) => Turno) => setTurnos((all) => (all[frente] ? { ...all, [frente]: fn(all[frente]) } : all));
    setTurnos((all) => ({ ...all, [frente]: { pregunta: content, respuesta: "", pasos: [], ts: new Date().toISOString(), terminado: false } }));
    void (async () => {
      let failed = false;
      try {
        await streamChat([{ role: "user", content }], (d) => patch((t) => ({ ...t, respuesta: t.respuesta + d })), {
          front: frente,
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
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, loaded, active, panel, byId, specsDe, turnos, borradores, id, refresh, showPanel],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFrentes(): Frentes {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useFrentes requiere <FrentesProvider> en el árbol");
  return ctx;
}
