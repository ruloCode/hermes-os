"use client";

// Agentes por frente: cuál está abierto, qué panel se ve (conversación, ficha,
// specs) y su conversación. Un solo poll para la barra y para lo que esté abierto.
// Los turnos en curso viven aquí, no en la vista: cambiar de agente o de
// pantalla no corta una respuesta a medias.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { TURNO_VACIO, aplicarEvento, respondiendo, type Adjunto, type EstadoTurno, type EventoTurno, type FrenteMessage, type FrenteResumen, type FrenteSpec, type TurnoVivo } from "@hermes/shared";
import { adelantarEnCola, borrarAdjunto, detenerTurno, enviarMensaje, getFrentes, getMessages, getSpecs, quitarDeCola, reintentarTurno, seguirCola, subirAdjunto, urlTurnos, type AvisoTurno } from "@/lib/frentes-api";
import { usePathname } from "next/navigation";
import { oirPase, paseActual, ponerPase } from "@/lib/candado";
import { seguirAbierto } from "@/lib/candado-api";
import { uuid } from "@/lib/hermes";
import { useWorkspace } from "./WorkspaceContext";

export type FrentePanel = { view: "chat" } | { view: "ficha" } | { view: "specs"; id?: string };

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
  /** El agente abierto pide su clave. */
  bloqueado: boolean;
  open: (id: string, panel?: FrentePanel) => void;
  panel: FrentePanel;
  setPanel: (p: FrentePanel) => void;
  /** null = todavía cargando. */
  messages: FrenteMessage[] | null;
  /** Lo que responde el agente abierto y lo que espera detrás. */
  turno: TurnoVivo | null;
  cola: EstadoTurno["cola"];
  /** El de todos los agentes, para la barra. */
  turnos: Record<string, EstadoTurno>;
  /** Specs del agente abierto y las juntas que ya se convirtieron. */
  specs: FrenteSpec[];
  juntasHechas: string[];
  /** Envía el texto con los adjuntos listos; si está ocupado, queda en cola. false = no hay nada que enviar o algo sigue subiendo. */
  /** `con` = archivos que ya están en la conversación (editar una imagen); no toca la bandeja. */
  send: (text: string, to?: string, con?: Adjunto[]) => boolean;
  /** Por qué no salió el último mensaje de cada agente. */
  fallos: Record<string, string>;
  stop: () => void;
  reintentar: () => void;
  seguir: () => void;
  adelantar: (mid: string) => void;
  quitar: (mid: string) => void;
  /** Lo saca de la cola y lo devuelve al campo de texto. */
  corregir: (mid: string) => void;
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

const SIN_COLA: EstadoTurno["cola"] = [];

/** Solo si no estás mirando y ya diste el permiso: Hermes no lo pide por su cuenta. */
function avisar(nombre: string | undefined, texto: string): void {
  if (!nombre || document.visibilityState === "visible" || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const n = new Notification(`${nombre} terminó`, { body: texto.replace(/[*_`#>]/g, "").slice(0, 140) });
  n.onclick = () => window.focus();
}

const Ctx = createContext<Frentes | null>(null);
const ACTIVE_KEY = "hermes_frente";
const MODELOS_KEY = "hermes_modelos";
const BORRADORES_KEY = "hermes_borradores";
/** Los trozos de texto se juntan y se pintan a este ritmo. */
const CUADRO_MS = 40;
/** Igual que ADJUNTOS_POR_MENSAJE en el agente. */
const MAX_ADJUNTOS = 10;
const POLL_MS = 15_000;
/** Con uso, el candado se renueva como mucho a este ritmo. */
const RENOVAR_MS = 60_000;
const sinPase = () => null;

export function FrentesProvider({ children }: { children: React.ReactNode }) {
  const ws = useWorkspace();
  const [list, setList] = useState<FrenteResumen[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [panel, setPanel] = useState<FrentePanel>({ view: "chat" });
  const [byId, setById] = useState<Record<string, FrenteMessage[]>>({});
  const [specsDe, setSpecsDe] = useState<Record<string, { specs: FrenteSpec[]; juntas: string[] }>>({});
  const [turnos, setTurnos] = useState<Record<string, EstadoTurno>>({});
  const [fallos, setFallos] = useState<Record<string, string>>({});
  const [visible, setVisible] = useState(true);
  const [borradores, setBorradores] = useState<Record<string, string>>({});
  const [adjuntos, setAdjuntos] = useState<Record<string, AdjuntoLocal[]>>({});
  const [modelos, setModelos] = useState<Record<string, string>>({});
  const active = list.find((f) => f.id === activeId) ?? list[0] ?? null;
  const id = active?.id ?? null;
  const idRef = useRef(id);
  idRef.current = id;
  const pase = useSyncExternalStore(oirPase, paseActual, sinPase);
  const llave = pase?.pase ?? null;
  const bloqueado = !!active?.candado && !llave;

  useEffect(() => {
    try {
      setActiveId(localStorage.getItem(ACTIVE_KEY));
      setModelos(JSON.parse(localStorage.getItem(MODELOS_KEY) ?? "{}") as Record<string, string>);
      setBorradores(JSON.parse(localStorage.getItem(BORRADORES_KEY) ?? "{}") as Record<string, string>);
    } catch {
      /* sin storage */
    }
  }, []);

  const loadMessages = useCallback(async (frente: string) => {
    const antes = paseActual()?.pase;
    try {
      const [msgs, sp] = await Promise.all([getMessages(frente), getSpecs(frente).catch(() => null)]);
      // Se bloqueó mientras llegaba: no se guarda nada de lo que traía.
      if (antes && antes !== paseActual()?.pase) return false;
      setById((m) => ({ ...m, [frente]: msgs }));
      if (sp) setSpecsDe((m) => ({ ...m, [frente]: sp }));
      return true;
    } catch {
      return false; // el agente no responde: la barra ya lo dice
    }
  }, []);

  const refresh = useCallback(() => {
    const antes = paseActual()?.pase;
    void getFrentes()
      .then((l) => {
        if (antes !== paseActual()?.pase) return;
        // El agente ya no reconoce el pase (venció o se reinició).
        if (antes && l.some((f) => f.candado === "cerrado")) ponerPase(null);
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
    if (id && !bloqueado) void loadMessages(id);
  }, [id, bloqueado, loadMessages]);

  const turnosRef = useRef(turnos);

  // ── Candado ─────────────────────────────────────────────────────────────
  // Al abrir se trae todo; al cerrar no queda nada de lo hablado en la ventana.
  const conCandado = useRef(new Set<string>());
  for (const x of list) if (x.candado) conCandado.current.add(x.id);
  const estuvoAbierto = useRef(false);
  useEffect(() => {
    if (llave) {
      estuvoAbierto.current = true;
      refresh();
    } else if (estuvoAbierto.current) {
      const sin = <T,>(m: Record<string, T>) => Object.fromEntries(Object.entries(m).filter(([k]) => !conCandado.current.has(k)));
      setById(sin);
      setTurnos((t) => (turnosRef.current = sin(t)));
      setPanel({ view: "chat" });
      setList((l) => l.map((x) => (x.candado ? { ...x, candado: "cerrado", ultimo: null, ...(x.pendientes ? { pendientes: { ...x.pendientes, sigue: null } } : {}) } : x)));
    }
  }, [llave, refresh]);
  const vence = pase?.vence;
  useEffect(() => {
    if (!vence) return;
    const t = setTimeout(() => ponerPase(null), Math.max(0, vence - Date.now()));
    return () => clearTimeout(t);
  }, [vence]);
  const enFinanzas = usePathname() === "/finanzas";
  const enUso = (!!active?.candado || enFinanzas) && !!llave;
  useEffect(() => {
    if (!enUso) return;
    let ultimo = Date.now();
    const uso = () => {
      if (Date.now() - ultimo < RENOVAR_MS) return;
      ultimo = Date.now();
      void seguirAbierto();
    };
    const que = ["pointerdown", "keydown", "wheel"] as const;
    for (const e of que) window.addEventListener(e, uso, { passive: true });
    return () => que.forEach((e) => window.removeEventListener(e, uso));
  }, [enUso]);

  // ── Turnos: corren en el agente; aquí se siguen ─────────────────────────
  const listRef = useRef(list);
  listRef.current = list;
  const algoCorre = Object.values(turnos).some(respondiendo);
  useEffect(() => {
    const ver = () => setVisible(document.visibilityState === "visible");
    ver();
    document.addEventListener("visibilitychange", ver);
    return () => document.removeEventListener("visibilitychange", ver);
  }, []);
  // Escondida y sin nada en marcha se cierra: el navegador admite pocas conexiones a la vez.
  const oyendo = visible || algoCorre;
  useEffect(() => {
    if (!oyendo) return;
    let es: EventSource | null = null;
    let otra: ReturnType<typeof setTimeout> | undefined;
    let cuadro: ReturnType<typeof setTimeout> | undefined;
    let porPintar: { frente: string; ev: EventoTurno }[] = [];
    const poner = (t: Record<string, EstadoTurno>) => setTurnos((turnosRef.current = t));
    const pintar = () => {
      cuadro = undefined;
      const lote = porPintar;
      porPintar = [];
      const next = { ...turnosRef.current };
      for (const { frente, ev } of lote) {
        const antes = next[frente] ?? TURNO_VACIO;
        next[frente] = aplicarEvento(antes, ev);
        if (ev.k === "fin" && antes.turno?.id === ev.id) {
          // Pasa a la conversación en el mismo cuadro; enseguida llega la copia guardada.
          const t = antes.turno;
          const base = { ts: new Date().toISOString() };
          const suya: FrenteMessage[] = [
            { ...base, id: `${t.id}-p`, role: "user", content: t.texto, adjuntos: t.adjuntos },
            { ...base, id: `${t.id}-r`, role: "assistant", content: t.respuesta, adjuntos: t.imagenes, proceso: t.proceso, segundos: ev.segundos, detenido: ev.detenido },
          ];
          setById((m) => (m[frente] ? { ...m, [frente]: [...m[frente], ...suya] } : m));
          void loadMessages(frente);
          if (!ev.detenido) avisar(listRef.current.find((x) => x.id === frente)?.nombre, conCandado.current.has(frente) ? "" : t.respuesta);
        }
      }
      poner(next);
    };
    const abrir = () => {
      es = new EventSource(urlTurnos());
      es.onmessage = (e) => {
        const a = JSON.parse(e.data as string) as AvisoTurno;
        if ("todos" in a) {
          porPintar = [];
          // Lo que terminó mientras no se oía ya está guardado.
          if (idRef.current) void loadMessages(idRef.current);
          poner(a.todos);
        } else if ("ev" in a) {
          porPintar.push(a);
          cuadro ??= setTimeout(pintar, CUADRO_MS);
        }
      };
      es.onerror = () => {
        // Un corte lo reintenta el navegador solo; un rechazo lo deja cerrado.
        if (es?.readyState === EventSource.CLOSED) otra = setTimeout(abrir, 3_000);
      };
    };
    abrir();
    return () => {
      es?.close();
      clearTimeout(otra);
      if (cuadro) (clearTimeout(cuadro), pintar());
    };
    // El pase va en la dirección: al abrir o cerrar el candado se conecta de nuevo.
  }, [oyendo, loadMessages, llave]);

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

  const setBorrador = (frente: string, text: string) =>
    setBorradores((b) => {
      const next = { ...b, [frente]: text };
      if (!text) delete next[frente];
      try {
        localStorage.setItem(BORRADORES_KEY, JSON.stringify(Object.fromEntries(Object.entries(next).filter(([k]) => !conCandado.current.has(k)))));
      } catch {
        /* vale solo para esta vez */
      }
      return next;
    });
  const borradoresRef = useRef(borradores);
  borradoresRef.current = borradores;

  /** Un mensaje que no salió, o que se quiere corregir, vuelve al campo sin pisar lo escrito. */
  const devolver = (frente: string, texto: string, archivos: Adjunto[]) => {
    setBorrador(frente, [texto, borradoresRef.current[frente]].filter(Boolean).join("\n\n"));
    if (archivos.length) cambiarAdjuntos(frente, (l) => [...archivos.map((a): AdjuntoLocal => ({ key: a.id, nombre: a.nombre, estado: "listo", subido: a })), ...l]);
  };

  const send = (text: string, to?: string, con?: Adjunto[]) => {
    const texto = text.trim();
    const frente = to ?? id;
    if (!frente) return false;
    const bandeja = adjuntos[frente] ?? [];
    if (bandeja.some((a) => a.estado === "subiendo")) return false;
    const van = [...(con ?? []), ...bandeja.flatMap((a) => (a.subido ? [a.subido] : []))];
    if (!texto && !van.length) return false;
    // Los que fallaron se quedan en la bandeja: no salieron y hay que verlo.
    if (bandeja.length) {
      for (const a of bandeja) if (a.subido && a.preview) URL.revokeObjectURL(a.preview);
      cambiarAdjuntos(frente, (l) => l.filter((a) => !a.subido));
    }
    const fallo = (motivo: string | null) => setFallos(({ [frente]: _antes, ...resto }) => (motivo ? { ...resto, [frente]: motivo } : resto));
    fallo(null);
    void enviarMensaje(frente, { id: uuid(), texto, adjuntos: van.map((a) => a.id), modelo: modelos[frente] }).then((motivo) => {
      if (!motivo) return;
      fallo(motivo);
      devolver(frente, texto, van);
    });
    return true;
  };

  const corregir = async (mid: string) => {
    if (!id) return;
    const m = await quitarDeCola(id, mid);
    if (m) devolver(id, m.texto, m.adjuntos);
  };

  const value = useMemo<Frentes>(
    () => ({
      list,
      loaded,
      active,
      bloqueado,
      open,
      panel,
      setPanel,
      messages: id && !bloqueado ? (byId[id] ?? null) : null,
      turno: (id && turnos[id]?.turno) || null,
      cola: (id && turnos[id]?.cola) || SIN_COLA,
      turnos,
      specs: (id && specsDe[id]?.specs) || [],
      juntasHechas: (id && specsDe[id]?.juntas) || [],
      send,
      fallos,
      stop: () => id && void detenerTurno(id),
      reintentar: () => id && void reintentarTurno(id),
      seguir: () => id && void seguirCola(id),
      adelantar: (mid) => id && void adelantarEnCola(id, mid),
      quitar: (mid) => id && void quitarDeCola(id, mid),
      corregir: (mid) => void corregir(mid),
      refresh,
      borradores,
      setBorrador,
      adjuntos,
      adjuntar,
      quitarAdjunto,
      modelos,
      setModelo,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, loaded, active, bloqueado, panel, byId, specsDe, turnos, fallos, borradores, adjuntos, modelos, id, refresh, showPanel],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFrentes(): Frentes {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useFrentes requiere <FrentesProvider> en el árbol");
  return ctx;
}
