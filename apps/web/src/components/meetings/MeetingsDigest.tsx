"use client";

import { useEffect, useState } from "react";
import { clockOf, dayKeyOf, type MeetingDigestResponse } from "@hermes/shared";
import { getMeetingsDigest } from "@/lib/hermes";
import { Segmented } from "@/components/ui/Segmented";
import { Button } from "@/components/ui/Button";
import { CommitmentGroups, Item } from "./MeetingOutcomes";

type Range = "1" | "3" | "7";
const TZ = "America/Bogota";

/**
 * Lo que dejaron las juntas del proyecto hoy (o en 3 / 7 días): decisiones,
 * compromisos por persona, preguntas abiertas y accionables sin decidir, cada
 * cosa con la junta de la que salió. Es el puente entre grabar y planear. Todo
 * sale de las actas guardadas (sin modelo): si no hay juntas en el rango, lo
 * dice en una línea.
 */
export function MeetingsDigest({
  project,
  refreshKey,
  onOpen,
}: {
  project: string;
  /** Cambia cuando entra una junta nueva: vuelve a pedir el resumen. */
  refreshKey: number;
  onOpen: (meetingId: string) => void;
}) {
  const [range, setRange] = useState<Range>("1");
  const [digest, setDigest] = useState<MeetingDigestResponse | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    void getMeetingsDigest(project, Number(range)).then((d) => {
      if (!alive) return;
      setDigest(d);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, [project, range, refreshKey]);

  // Agente viejo o caído: el bloque no existe (nada de un marco vacío).
  if (!loaded || !digest) return null;

  const multiDay = digest.from !== digest.to;
  const stamp = (iso: string) =>
    multiDay ? `${dayKeyOf(iso, TZ).slice(5)} ${clockOf(iso, TZ)}` : clockOf(iso, TZ);
  const from = (f: { meetingId: string; meetingTitle: string; fecha: string }) =>
    digest.meetings.length > 1 ? (
      <button
        type="button"
        onClick={() => onOpen(f.meetingId)}
        className="ml-2 cursor-pointer text-xs text-text-faint hover:text-accent"
        title={`Abrir la junta: ${f.meetingTitle}`}
      >
        {stamp(f.fecha)} · {f.meetingTitle}
      </button>
    ) : null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(digest.markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* sin permiso de portapapeles: no pasa nada */
    }
  };

  const n = digest.meetings.length;
  const pending = digest.commitments.reduce((a, g) => a + g.items.length, 0);

  return (
    <section className="mt-7">
      <div className="mb-2 flex min-h-7 flex-wrap items-center justify-between gap-2 px-2">
        <h3 className="flex items-center gap-2 text-xs font-medium text-text-dim">
          Lo que dejaron las juntas
          {n > 0 && (
            <span className="text-text-faint tabular-nums">
              {n} {n === 1 ? "junta" : "juntas"}
              {digest.totalMinutes ? ` · ${digest.totalMinutes} min` : ""}
            </span>
          )}
        </h3>
        <div className="flex items-center gap-2">
          {n > 0 && (
            <Button variant="ghost" size="xs" onClick={() => void copy()} title="Copia el resumen en markdown para pegarlo al equipo o a un agente">
              {copied ? "Copiado" : "Copiar"}
            </Button>
          )}
          <Segmented<Range>
            size="sm"
            value={range}
            onChange={setRange}
            options={[
              { value: "1", label: "Hoy" },
              { value: "3", label: "3 días" },
              { value: "7", label: "7 días" },
            ]}
          />
        </div>
      </div>

      {n === 0 ? (
        <p className="px-2 text-sm text-text-faint">
          {range === "1" ? "Sin juntas hoy en este proyecto." : `Sin juntas en los últimos ${range} días.`}
        </p>
      ) : (
        <div className="space-y-6 px-2">
          {digest.decisions.length > 0 && (
            <Block title="Decisiones" count={digest.decisions.length}>
              <ul className="space-y-2">
                {digest.decisions.map((d, i) => (
                  <Item key={i} tone="accent" meta={d.by}>
                    {d.text}
                    {from(d)}
                  </Item>
                ))}
              </ul>
            </Block>
          )}
          {digest.commitments.length > 0 && (
            <Block title="Compromisos" count={pending}>
              <CommitmentGroups groups={digest.commitments} after={from} />
            </Block>
          )}
          {digest.questions.length > 0 && (
            <Block title="Preguntas abiertas" count={digest.questions.length}>
              <ul className="space-y-2">
                {digest.questions.map((q, i) => (
                  <Item key={i} tone="amber">
                    {q.text}
                    {from(q)}
                  </Item>
                ))}
              </ul>
            </Block>
          )}
          {digest.risks.length > 0 && (
            <Block title="Riesgos" count={digest.risks.length}>
              <ul className="space-y-2">
                {digest.risks.map((r, i) => (
                  <Item key={i} tone="red">
                    {r.text}
                    {from(r)}
                  </Item>
                ))}
              </ul>
            </Block>
          )}
          {digest.undecided.length > 0 && (
            <Block title="Accionables sin decidir" count={digest.undecided.length}>
              <ul className="space-y-2">
                {digest.undecided.map((a, i) => (
                  <Item key={i} tone="dim">
                    <button
                      type="button"
                      onClick={() => onOpen(a.meetingId)}
                      className="cursor-pointer text-left hover:text-accent"
                      title="Abrir la junta para decidir: ejecutar, Linear o ignorar"
                    >
                      {a.title}
                    </button>
                    <span className="ml-2 text-xs text-text-faint">{a.one_liner}</span>
                  </Item>
                ))}
              </ul>
            </Block>
          )}
          {digest.decisions.length + pending + digest.questions.length + digest.risks.length + digest.undecided.length === 0 && (
            <p className="text-sm text-text-faint">
              {digest.unanalyzed > 0
                ? "Estas actas son de antes del análisis de decisiones. Ábrelas y usa «Sacar decisiones y compromisos»."
                : "Estas juntas no dejaron decisiones, compromisos ni preguntas abiertas."}
            </p>
          )}
          {digest.unanalyzed > 0 &&
            digest.decisions.length + pending + digest.questions.length > 0 && (
              <p className="text-xs text-text-faint">
                {digest.unanalyzed} {digest.unanalyzed === 1 ? "acta del rango es" : "actas del rango son"} de antes
                del análisis de decisiones y aquí solo cuentan como junta.
              </p>
            )}
        </div>
      )}
    </section>
  );
}

function Block({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-text">
        {title}
        <span className="font-normal text-text-faint tabular-nums">{count}</span>
      </p>
      {children}
    </div>
  );
}
