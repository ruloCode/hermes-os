"use client";

// DICTADO: un solo motor para toda la app.
//
// Dos capas a la vez. El reconocedor del navegador muestra el texto mientras
// hablas; la grabación (por trozos, en este equipo) es la fuente del texto
// final. Callarse NO termina el dictado: Chrome corta su reconocedor en cada
// silencio y aquí se vuelve a abrir. Nada se envía solo.

import { desktopApp } from "@/lib/desktop";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Correccion } from "@hermes/shared";
import { finishDictado, editVocabulario } from "@/lib/frentes-api";
import { clearDictado, putChunk, putMeta, readDictado, type DictadoGuardado } from "@/lib/dictation-store";
import { useFrentes } from "./FrentesProvider";
import { useLiveMeeting } from "./LiveMeetingProvider";
import { useWorkspace } from "./WorkspaceContext";

export type DictadoEstado = "nada" | "oyendo" | "pausa" | "terminando" | "revisar";

interface SpeechResultLike {
  0: { transcript: string };
  isFinal: boolean;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<SpeechResultLike> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
}

function speechCtor(): (new () => Recognition) | null {
  // En la app de Mac el reconocedor de Chrome existe pero no funciona (es un servicio de Google).
  if (typeof window === "undefined" || desktopApp()) return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Por debajo de esto no hay ni ruido de cuarto: el micrófono no está captando. */
const MUDO = 0.004;

const join = (...parts: string[]) => parts.map((p) => p.trim()).filter(Boolean).join(" ");

interface Dictado {
  estado: DictadoEstado;
  /** Agente al que se le dicta. */
  frente: string | null;
  /** Spec que se está corrigiendo por voz (null = va a la conversación). */
  spec: string | null;
  /** La spec a la vista: lo que se dicte mientras tanto es para ella. */
  setSpecVisible: (id: string | null) => void;
  /** Lo reconocido en firme y lo que todavía puede cambiar. */
  vivo: string;
  interino: string;
  /** Hay reconocedor en vivo (si no, el texto llega al terminar). */
  enVivo: boolean;
  segundos: number;
  /** Varios segundos grabando y no entra sonido: casi siempre es el micrófono equivocado. */
  mudo: boolean;
  /** Nombre del micrófono en uso, como lo da el sistema. */
  micro: string;
  /** Volumen 0..1 de los últimos instantes: se lee por cuadro, no por render. */
  niveles: React.RefObject<number[]>;
  texto: string;
  setTexto: (t: string) => void;
  literal: string;
  correcciones: Correccion[];
  aviso: string | null;
  error: string | null;
  /** Un dictado que quedó sin enviar (recarga o cancelado). */
  pendiente: DictadoGuardado | null;
  bloqueado: string | null;
  empezar: (seguir?: boolean) => Promise<void>;
  pausar: () => void;
  seguir: () => void;
  terminar: () => Promise<void>;
  cancelar: () => void;
  recuperar: () => Promise<void>;
  descartar: () => void;
  devolver: (c: Correccion) => void;
  /** El texto ya se envió: se borra la grabación. */
  enviado: () => void;
}

const Ctx = createContext<Dictado | null>(null);

export function DictationProvider({ children }: { children: React.ReactNode }) {
  const { active, setPanel } = useFrentes();
  const ws = useWorkspace();
  const live = useLiveMeeting();
  const [estado, setEstado] = useState<DictadoEstado>("nada");
  const [frente, setFrente] = useState<string | null>(null);
  const [spec, setSpec] = useState<string | null>(null);
  const specVisible = useRef<string | null>(null);
  const setSpecVisible = useCallback((id: string | null) => {
    specVisible.current = id;
  }, []);
  const [vivo, setVivo] = useState("");
  const [interino, setInterino] = useState("");
  const [enVivo, setEnVivo] = useState(true);
  const [segundos, setSegundos] = useState(0);
  const [mudo, setMudo] = useState(false);
  const [micro, setMicro] = useState("");
  const [texto, setTextoState] = useState("");
  const [literal, setLiteral] = useState("");
  const [correcciones, setCorrecciones] = useState<Correccion[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState<DictadoGuardado | null>(null);

  const estadoRef = useRef(estado);
  estadoRef.current = estado;
  const niveles = useRef<number[]>([]);
  const vivoRef = useRef("");
  const interinoRef = useRef("");
  const segRef = useRef(0);
  const chunkN = useRef(0);
  const meta = useRef<DictadoGuardado | null>(null);
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const media = useRef<{ rec: MediaRecorder; stream: MediaStream; ctx: AudioContext; timer: ReturnType<typeof setInterval> } | null>(null);
  const speech = useRef<Recognition | null>(null);
  /** Lo ya escrito cuando se eligió «Seguir dictando». */
  const base = useRef("");
  const tocado = useRef(false);
  const starting = useRef(false);
  const corrida = useRef(0);

  const bloqueado = live.active ? "Hay una junta en vivo: el dictado entraría al acta. Escribe." : null;

  const setTexto = (t: string) => {
    tocado.current = true;
    setTextoState(t);
  };

  const stopSpeech = useCallback(() => {
    const r = speech.current;
    speech.current = null;
    if (!r) return;
    r.onend = r.onerror = r.onresult = null;
    try {
      r.abort();
    } catch {
      /* ya cerrado */
    }
    // Lo que quedó a medias también se dijo.
    vivoRef.current = join(vivoRef.current, interinoRef.current);
    interinoRef.current = "";
    setVivo(vivoRef.current);
    setInterino("");
  }, []);

  const startSpeech = useCallback(() => {
    const Ctor = speechCtor();
    if (!Ctor) return setEnVivo(false);
    let fatal = false;
    let fails = 0;
    const openOne = () => {
      const prev = vivoRef.current;
      const r = new Ctor();
      r.lang = "es-CO";
      r.continuous = true;
      r.interimResults = true;
      r.onresult = (e) => {
        fails = 0;
        let fin = "";
        let mid = "";
        for (let i = 0; i < e.results.length; i++) {
          const x = e.results[i];
          if (x.isFinal) fin = join(fin, x[0].transcript);
          else mid = join(mid, x[0].transcript);
        }
        vivoRef.current = join(prev, fin);
        interinoRef.current = mid;
        setVivo(vivoRef.current);
        setInterino(mid);
      };
      r.onerror = (e) => {
        // Sin reconocedor en vivo la grabación sigue: el texto sale de ella.
        if (["not-allowed", "service-not-allowed", "language-not-supported"].includes(e.error)) fatal = true;
        else if (e.error !== "no-speech") fails += 1;
      };
      r.onend = () => {
        if (speech.current !== r) return;
        vivoRef.current = join(vivoRef.current, interinoRef.current);
        interinoRef.current = "";
        setVivo(vivoRef.current);
        setInterino("");
        if (fatal || fails > 5) {
          speech.current = null;
          return setEnVivo(false);
        }
        setTimeout(() => speech.current === r && estadoRef.current === "oyendo" && openOne(), fails ? 1000 : 120);
      };
      speech.current = r;
      try {
        r.start();
      } catch {
        speech.current = null;
        setEnVivo(false);
      }
    };
    setEnVivo(true);
    openOne();
  }, []);

  const closeMedia = useCallback(() => {
    const m = media.current;
    media.current = null;
    if (!m) return;
    clearInterval(m.timer);
    m.stream.getTracks().forEach((t) => t.stop());
    void m.ctx.close();
  }, []);

  const saveMeta = () => {
    if (!meta.current) return;
    meta.current = { ...meta.current, segundos: segRef.current, vivo: join(base.current, vivoRef.current, interinoRef.current) };
    void putMeta(meta.current).catch(() => undefined);
  };

  const empezar = async (seguir = false) => {
    if (starting.current || bloqueado || !active || !["nada", "revisar"].includes(estadoRef.current)) return;
    starting.current = true;
    corrida.current += 1;
    setError(null);
    setAviso(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const mime = ["audio/webm;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
      const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32_000 });
      await writes.current.catch(() => undefined);
      await clearDictado();
      base.current = seguir ? texto : "";
      vivoRef.current = "";
      interinoRef.current = "";
      segRef.current = 0;
      chunkN.current = 0;
      niveles.current = [];
      tocado.current = false;
      const to = seguir && frente ? frente : active.id;
      meta.current = { frente: to, segundos: 0, mime: rec.mimeType || "audio/webm", vivo: base.current, ts: Date.now() };
      const para = seguir ? spec : specVisible.current;
      setFrente(to);
      setSpec(para);
      setPendiente(null);
      setVivo("");
      setInterino("");
      setSegundos(0);
      setCorrecciones([]);
      rec.ondataavailable = (e) => {
        if (!e.data.size) return;
        const n = chunkN.current++;
        writes.current = writes.current.then(() => putChunk(n, e.data)).catch(() => undefined);
        saveMeta();
      };
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      let ticks = 0;
      let callado = 0;
      setMudo(false);
      setMicro(stream.getAudioTracks()[0]?.label ?? "");
      const timer = setInterval(() => {
        if (estadoRef.current !== "oyendo") return;
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        niveles.current = [...niveles.current.slice(-63), Math.min(1, Math.sqrt(sum / buf.length) * 7)];
        callado = (niveles.current.at(-1) ?? 0) < MUDO ? callado + 1 : 0;
        setMudo(callado >= 40);
        ticks += 1;
        if (ticks % 10 === 0) {
          segRef.current += 1;
          setSegundos(segRef.current);
        }
      }, 100);
      media.current = { rec, stream, ctx, timer };
      // Audífonos desconectados a mitad: lo dicho queda; se pasa a pausa y se avisa.
      stream.getAudioTracks()[0]?.addEventListener("ended", () => {
        if (estadoRef.current === "oyendo" || estadoRef.current === "pausa") {
          setAviso("El micrófono se desconectó. Lo que dijiste está guardado.");
          void terminarRef.current();
        }
      });
      rec.start(1000);
      estadoRef.current = "oyendo";
      setEstado("oyendo");
      startSpeech();
      if (!para) setPanel({ view: "chat" });
      ws.showPanel("consola");
    } catch (err) {
      closeMedia();
      const denied = err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError");
      setError(denied ? "El navegador no deja usar el micrófono. Actívalo en el candado de la barra de direcciones." : "No se pudo abrir el micrófono.");
    } finally {
      starting.current = false;
    }
  };

  const pausar = () => {
    if (estadoRef.current !== "oyendo") return;
    media.current?.rec.pause();
    stopSpeech();
    setEstado("pausa");
  };
  const seguir = () => {
    if (estadoRef.current !== "pausa") return;
    media.current?.rec.resume();
    estadoRef.current = "oyendo";
    setEstado("oyendo");
    startSpeech();
  };

  /** Detiene la grabación y espera a que su último trozo quede guardado. */
  const closeRecording = async () => {
    stopSpeech();
    const m = media.current;
    if (m && m.rec.state !== "inactive") {
      await new Promise<void>((resolve) => {
        m.rec.addEventListener("stop", () => resolve(), { once: true });
        m.rec.stop();
      });
    }
    closeMedia();
    await writes.current.catch(() => undefined);
    saveMeta();
  };

  const procesar = async (to: string, audio: Blob | null, visto: string, previo: string) => {
    const run = ++corrida.current;
    tocado.current = false;
    setLiteral(join(previo, visto));
    setTextoState(join(previo, visto));
    setError(null);
    setEstado("terminando");
    try {
      const r = await finishDictado(to, audio, visto);
      if (run !== corrida.current) return;
      setLiteral(join(previo, r.literal));
      setCorrecciones(r.correcciones);
      if (r.aviso) setAviso(r.aviso);
      // Si ya empezaste a corregir a mano, tu texto manda.
      if (!tocado.current) setTextoState(previo ? `${previo.trim()}\n\n${r.texto}` : r.texto);
    } catch (err) {
      if (run !== corrida.current) return;
      setError(err instanceof Error ? err.message : String(err));
    }
    setEstado("revisar");
  };

  const terminar = async () => {
    if (estadoRef.current !== "oyendo" && estadoRef.current !== "pausa") return;
    estadoRef.current = "terminando";
    setEstado("terminando");
    await closeRecording();
    const saved = await readDictado();
    await procesar(meta.current?.frente ?? active?.id ?? "hermes", saved?.audio ?? null, vivoRef.current, base.current);
  };
  const terminarRef = useRef(terminar);
  terminarRef.current = terminar;

  const cancelar = () => {
    if (estadoRef.current === "nada") return;
    corrida.current += 1;
    const recording = estadoRef.current === "oyendo" || estadoRef.current === "pausa";
    estadoRef.current = "nada";
    setEstado("nada");
    setError(null);
    setAviso(null);
    void (async () => {
      if (recording) await closeRecording();
      // Un Esc de más no borra lo dicho: queda para recuperarlo.
      if (meta.current && meta.current.segundos >= 3) setPendiente(meta.current);
      else await clearDictado();
    })();
  };

  const recuperar = async () => {
    const saved = await readDictado();
    setPendiente(null);
    if (!saved) return setError("Ese dictado ya no está guardado.");
    base.current = "";
    setSpec(null);
    meta.current = saved.meta;
    vivoRef.current = saved.meta.vivo;
    setFrente(saved.meta.frente);
    setSegundos(saved.meta.segundos);
    await procesar(saved.meta.frente, saved.audio, saved.meta.vivo, "");
  };

  const limpiar = () => {
    corrida.current += 1;
    meta.current = null;
    setPendiente(null);
    setSpec(null);
    setEstado("nada");
    setTextoState("");
    setLiteral("");
    setCorrecciones([]);
    setAviso(null);
    setError(null);
    void clearDictado();
  };

  const devolver = (c: Correccion) => {
    setTexto(texto.split(c.a).join(c.de));
    setCorrecciones((l) => l.filter((x) => x !== c));
    if (frente) void editVocabulario(frente, { devolver: c }).catch(() => undefined);
  };

  // Un dictado que quedó de antes de recargar.
  useEffect(() => {
    void readDictado().then((d) => {
      if (d && d.meta.segundos >= 3 && estadoRef.current === "nada") setPendiente(d.meta);
    });
    return () => {
      stopSpeech();
      closeMedia();
    };
  }, [stopSpeech, closeMedia]);

  // Empezó una junta mientras se dictaba: el micrófono pasa a la junta.
  useEffect(() => {
    if (live.active) void terminarRef.current();
  }, [live.active]);

  // ⌥Espacio: empezar y terminar. Esc: cancelar.
  const keys = useRef({ empezar, terminar, cancelar });
  keys.current = { empezar, terminar, cancelar };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" && e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
        e.preventDefault(); // si no, escribe un espacio duro
        if (e.repeat) return;
        const s = estadoRef.current;
        if (s === "nada") void keys.current.empezar();
        else if (s === "revisar") void keys.current.empezar(true);
        else void keys.current.terminar();
      } else if (e.key === "Escape" && (estadoRef.current === "oyendo" || estadoRef.current === "pausa")) {
        e.preventDefault();
        e.stopPropagation();
        keys.current.cancelar();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const value = useMemo<Dictado>(
    () => ({ estado, frente, spec, setSpecVisible, vivo, interino, enVivo, segundos, mudo, micro, niveles, texto, setTexto, literal, correcciones, aviso, error, pendiente, bloqueado, empezar, pausar, seguir, terminar, cancelar, recuperar, descartar: limpiar, devolver, enviado: limpiar }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [estado, frente, spec, vivo, interino, enVivo, segundos, mudo, micro, texto, literal, correcciones, aviso, error, pendiente, bloqueado, active?.id],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDictation(): Dictado {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useDictation requiere <DictationProvider> en el árbol");
  return ctx;
}
