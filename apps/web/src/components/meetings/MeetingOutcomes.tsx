"use client";

import type { ReactNode } from "react";
import { commitmentsByPerson, type MeetingCommitment, type MeetingOutcomes } from "@hermes/shared";
import { OWNER } from "@/lib/owner";

/**
 * Lo que dejó UNA junta: decisiones, compromisos por persona, preguntas
 * abiertas y riesgos. Se lee, no se opera: va sin marco. Una sección sin datos
 * no se pinta.
 */
export function MeetingOutcomesView({ outcomes }: { outcomes: MeetingOutcomes }) {
  const groups = commitmentsByPerson(outcomes.commitments, { name: OWNER || undefined });
  return (
    <>
      {outcomes.decisions.length > 0 && (
        <OutcomeSection title="Decisiones" count={outcomes.decisions.length}>
          <ul className="space-y-2">
            {outcomes.decisions.map((d, i) => (
              <Item key={i} tone="accent" meta={d.by}>
                {d.text}
              </Item>
            ))}
          </ul>
        </OutcomeSection>
      )}

      {groups.length > 0 && (
        <OutcomeSection title="Compromisos" count={outcomes.commitments.length}>
          <CommitmentGroups groups={groups} />
        </OutcomeSection>
      )}

      {outcomes.questions.length > 0 && (
        <OutcomeSection title="Preguntas abiertas" count={outcomes.questions.length}>
          <ul className="space-y-2">
            {outcomes.questions.map((q, i) => (
              <Item key={i} tone="amber">
                {q}
              </Item>
            ))}
          </ul>
        </OutcomeSection>
      )}

      {outcomes.risks.length > 0 && (
        <OutcomeSection title="Riesgos" count={outcomes.risks.length}>
          <ul className="space-y-2">
            {outcomes.risks.map((r, i) => (
              <Item key={i} tone="red">
                {r}
              </Item>
            ))}
          </ul>
        </OutcomeSection>
      )}
    </>
  );
}

export function CommitmentGroups<T extends MeetingCommitment>({
  groups,
  after,
}: {
  groups: { who: string; mine: boolean; items: T[] }[];
  /** Dato de procedencia al final de cada compromiso (el resumen del día dice de qué junta salió). */
  after?: (c: T) => ReactNode;
}) {
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <div key={g.who}>
          <p className="mb-1.5 flex items-center gap-2 text-xs font-medium text-text-dim">
            {g.who}
            {g.mine && <span className="rounded-xs bg-selected px-1.5 py-px text-2xs text-accent">tú</span>}
          </p>
          <ul className="space-y-2">
            {g.items.map((c, i) => (
              <Item key={i} tone={g.mine ? "accent" : "dim"} meta={c.when}>
                {c.what}
                {after?.(c)}
              </Item>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

const DOT = {
  accent: "bg-accent",
  amber: "bg-amber",
  red: "bg-red",
  dim: "bg-text-faint",
} as const;

export function Item({
  tone,
  meta,
  children,
}: {
  tone: keyof typeof DOT;
  meta?: string;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-2.5 text-sm leading-relaxed text-text">
      <span aria-hidden className={`mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full ${DOT[tone]}`} />
      <span className="min-w-0">
        {children}
        {meta && <span className="ml-2 text-xs text-text-faint">{meta}</span>}
      </span>
    </li>
  );
}

export function OutcomeSection({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section>
      <h3 className="mb-2.5 flex min-h-7 items-center gap-2 text-sm font-semibold text-text">
        {title}
        {count != null && <span className="font-normal text-text-faint tabular-nums">{count}</span>}
      </h3>
      {children}
    </section>
  );
}
