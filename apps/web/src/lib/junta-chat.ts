"use client";

// Chat sobre el acta: se lee del agente y la respuesta llega por el mismo POST.

import { useCallback, useEffect, useRef, useState } from "react";
import { applyJuntaChat, type JuntaChatEvent, type JuntaChatMessage } from "@hermes/shared";
import { hermesFetch, hermesGet, hermesPost } from "./hermes";

const OCUPADO_CADA_MS = 2_000;

/** El motivo que dio el agente, o null si la pregunta entró. */
export async function askLiveChat(id: string, text: string, quote?: string): Promise<string | null> {
  try {
    const res = await hermesFetch(`/meetings/live/${encodeURIComponent(id)}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, quote }),
    });
    if (res.ok) return null;
    return ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "No pude enviar la pregunta.";
  } catch {
    return "No pude enviar la pregunta. Revisa la conexión con Hermes.";
  }
}

export const stopLiveChat = (id: string) =>
  hermesPost(`/meetings/live/${encodeURIComponent(id)}/chat/stop`).catch(() => undefined);

/** `mensajes` null = cargando, o este agente no tiene el chat. */
export function useActaChat(project: string, id: string) {
  const [mensajes, setMensajes] = useState<JuntaChatMessage[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const propio = useRef(false);
  const ruta = `/meetings/${encodeURIComponent(project)}/${encodeURIComponent(id)}/chat`;

  useEffect(() => {
    let vivo = true;
    let t: ReturnType<typeof setTimeout> | undefined;
    const leer = async () => {
      const r = await hermesGet<{ messages: JuntaChatMessage[]; busy: boolean }>(ruta).catch(() => null);
      if (!vivo || !r || propio.current) return;
      setOcupado(r.busy);
      // Se salió a mitad de una respuesta y volvió: se espera a que termine.
      setMensajes(r.busy ? r.messages.map((m, i) => (i === r.messages.length - 1 && !m.text ? { ...m, status: "writing" } : m)) : r.messages);
      if (r.busy) t = setTimeout(leer, OCUPADO_CADA_MS);
    };
    void leer();
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [ruta]);

  const preguntar = useCallback(
    async (text: string, quote?: string): Promise<string | null> => {
      if (propio.current) return "Espera a que conteste lo anterior.";
      propio.current = true;
      setOcupado(true);
      let salio = false;
      let motivo: string | null = null;
      try {
        const res = await hermesFetch(ruta, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, quote }),
        });
        if (!res.ok || !res.body) return ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "No pude enviar la pregunta.";
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const lineas = buf.split("\n");
          buf = lineas.pop() ?? "";
          for (const l of lineas) {
            if (!l.trim()) continue;
            const ev = JSON.parse(l) as JuntaChatEvent | { type: "error"; error: string };
            if (ev.type === "error") motivo = ev.error;
            else {
              salio = true;
              setMensajes((m) => applyJuntaChat(m ?? [], ev));
            }
          }
        }
        return salio ? null : motivo;
      } catch {
        if (!salio) return "No pude enviar la pregunta. Revisa la conexión con Hermes.";
        // Se cortó a la mitad: el agente la termina y la guarda; aquí queda lo que llegó.
        setMensajes((m) => m?.map((x) => (x.status === "writing" ? { ...x, status: "stopped" as const } : x)) ?? null);
        return null;
      } finally {
        propio.current = false;
        setOcupado(false);
      }
    },
    [ruta],
  );

  const detener = useCallback(() => void hermesPost(`${ruta}/stop`).catch(() => undefined), [ruta]);
  return { mensajes, ocupado, preguntar, detener };
}
