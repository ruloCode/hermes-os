"use client";

// Una ayuda a la vez: lo que conviene decir AHORA, en grande. Lo anterior y lo
// último que se dijo quedan al lado. Qué ayuda se destaca lo decide
// `pickLiveHelp` (shared), no el orden en que llegan.

import { useEffect, useMemo, useState } from "react";
import { looksLikeSilence, pickLiveHelp, type LiveSuggestionKind } from "@hermes/shared";
import { fmtLiveClock, liveSpeakerName, useLiveMeeting } from "@/state/LiveMeetingProvider";
import { SuggestionBody } from "./SuggestionBody";
import { TEAM_HELP, splitStreamingAngle } from "./LiveSuggestionsRail";

const QUE_ES: Partial<Record<LiveSuggestionKind, string>> = {
  decir: "Te preguntaron. Puedes decir",
  aportar: "Puedes aportar",
  preguntar: "Puedes preguntar",
  dato: "Un dato que sirve",
  rumbo: "Para volver al tema",
  pulir: "Dilo más claro",
  entender: "De qué están hablando",
};

const BOTON = "h-11 cursor-pointer rounded-sm border border-line-2 px-4 text-sm font-medium text-text transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50";

export function LiveFocus() {
  const live = useLiveMeeting();
  const [usadas, setUsadas] = useState<ReadonlySet<string>>(new Set());
  const [vista, setVista] = useState<{ id: string | null; desde: number }>({ id: null, desde: 0 });
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const items = useMemo(() => {
    const hechas = live.suggestions.map((s) => ({ ...s, manual: !!s.manual, escribiendo: false }));
    const ids = new Set(hechas.map((h) => h.id));
    const enCurso = live.streamingSuggestions
      .filter((s) => !ids.has(s.id) && !looksLikeSilence(s.text))
      .map((s) => {
        const { angle, body } = splitStreamingAngle(s.kind, s.text);
        return { id: s.id, kind: s.kind, text: body, why: s.trigger, atMs: s.atMs, angle, manual: false, escribiendo: true };
      })
      .filter((s) => s.text);
    return [...hechas, ...enCurso];
  }, [live.suggestions, live.streamingSuggestions]);

  const fuera = useMemo(() => new Set([...live.dismissed, ...usadas]), [live.dismissed, usadas]);
  const ahora = live.startedAt ? Date.now() - live.startedAt : 0;
  const elegida = pickLiveHelp(items, { current: vista.id, shownMs: Date.now() - vista.desde, gone: fuera }, ahora);
  useEffect(() => {
    if (elegida !== vista.id) setVista({ id: elegida, desde: Date.now() });
  }, [elegida, vista.id]);

  const actual = items.find((i) => i.id === elegida) ?? null;
  const antes = items.filter((i) => i.id !== elegida && !i.escribiendo && !live.dismissed.has(i.id)).sort((a, b) => b.atMs - a.atMs);
  const ultimas = live.segments.filter((s) => s.text.trim()).slice(-2);
  const pensando = live.suggesting || live.streamingSuggestions.length > 0;
  const puede = live.wsConnected && (live.isTeam ? live.fastCopilot : live.fastCopilot || !live.suggesting);

  return (
    <div className="flex min-h-0 flex-1 gap-8 max-lg:flex-col max-lg:overflow-y-auto">
      <section className="flex min-h-0 min-w-0 flex-1 flex-col max-lg:flex-none">
        <div aria-live="polite" className="mx-auto flex min-h-0 w-full max-w-[760px] flex-1 flex-col justify-center overflow-y-auto py-6 max-lg:flex-none max-lg:overflow-visible">
          {actual ? (
            <>
              <p className="text-md text-text-dim">
                {actual.manual ? "Lo que pediste" : (QUE_ES[actual.kind] ?? "Ayuda")}
                {actual.angle ? `, ${actual.angle.toLowerCase()}` : ""}
              </p>
              {actual.kind === "entender" || actual.kind === "pulir" ? (
                <div className="mt-3 [&_p]:text-lg [&_p]:leading-relaxed">
                  <SuggestionBody s={actual} />
                </div>
              ) : (
                <p className="mt-3 text-[32px] leading-[1.3] font-medium whitespace-pre-line text-text max-lg:text-2xl">{actual.text}</p>
              )}
              {actual.why && actual.kind !== "entender" && actual.kind !== "pulir" && <p className="mt-4 max-w-[60ch] text-md text-text-dim">{actual.why}</p>}
              {!actual.escribiendo && (
                <div className="mt-7 flex flex-wrap gap-2">
                  <button type="button" onClick={() => setUsadas((s) => new Set(s).add(actual.id))} className="h-11 cursor-pointer rounded-sm bg-text px-5 text-sm font-medium text-bg transition-opacity hover:opacity-90">
                    Ya lo usé
                  </button>
                  <button type="button" onClick={() => live.dismissSuggestion(actual.id)} className="h-11 cursor-pointer rounded-sm px-4 text-sm text-text-dim transition-colors hover:bg-hover hover:text-text">
                    No me sirve
                  </button>
                </div>
              )}
            </>
          ) : (
            <p className={`text-xl text-text-dim ${pensando ? "pulse-dot" : ""}`}>
              {pensando ? "Pensando en qué te sirve ahora…" : "Estoy escuchando. Te aviso cuando haya algo que valga la pena decir."}
            </p>
          )}
        </div>
        <div className="mx-auto flex w-full max-w-[760px] shrink-0 flex-wrap items-center gap-2 border-t border-line pt-4 pb-2">
          <span className="mr-1 text-sm text-text-dim">Pedir ayuda</span>
          {live.isTeam ? (
            TEAM_HELP.map((h) => (
              <button key={h.intent} type="button" title={h.title} disabled={!puede} onClick={() => live.suggestNow(h.intent)} className={BOTON}>
                {h.label.replace(/^¿|\?$/g, "")}
              </button>
            ))
          ) : (
            <button type="button" disabled={!puede} onClick={() => live.suggestNow()} className={BOTON}>
              Qué puedo decir ahora
            </button>
          )}
        </div>
      </section>

      <aside aria-label="Contexto de la junta" className="flex w-[320px] shrink-0 flex-col gap-6 border-l border-line pt-4 pl-6 max-lg:w-full max-lg:border-t max-lg:border-l-0 max-lg:pl-0">
        <div>
          <h3 className="text-sm font-medium text-text">Lo último que se dijo</h3>
          {ultimas.length === 0 && <p className="mt-2 text-sm text-text-dim">Todavía nada.</p>}
          {ultimas.map((s) => (
            <p key={s.id} className="mt-2 text-sm leading-relaxed text-text-dim">
              <span className="font-medium text-text">{liveSpeakerName(s.speaker, live.speakerNames, live.speakerOrder)}</span> {s.text.slice(-260)}
            </p>
          ))}
        </div>
        <div className="flex min-h-0 flex-1 flex-col">
          <h3 className="text-sm font-medium text-text">Ayudas anteriores</h3>
          <ul className="mt-1 min-h-0 flex-1 overflow-y-auto">
            {antes.length === 0 && <li className="mt-1 text-sm text-text-dim">Aquí quedan las que vayan pasando.</li>}
            {antes.map((s) => (
              <li key={s.id} className="border-t border-line py-3 text-sm leading-relaxed text-text-dim first:border-t-0">
                <span className="text-xs tabular-nums">{fmtLiveClock(s.atMs)}</span>
                <p className="mt-0.5 text-text">{s.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
