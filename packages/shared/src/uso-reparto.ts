/**
 * En qué se fue el gasto: por agente, por tarea y por modelo (lógica pura).
 *
 * Junta los dos registros: el de llamadas (usage-ledger) y el de corridas por
 * terminal (office-spend, solo `source: "run"`; las "task" ya están en el
 * primero). Son partes de lo que gastó Hermes, NO del límite del plan, que
 * también consumen otras apps. Tests en `apps/agent/src/usage/reparto.test.ts`.
 */
import { FRENTE_GENERAL, frenteOfProject, type Frente } from "./frentes.js";
import type { SpendEntry } from "./office-spend.js";
import type { CallEntry } from "./usage-ledger.js";

export interface ParteDeUso {
  /** null = de nadie: lo que corre de fondo sin ser de un agente. */
  id: string | null;
  nombre: string;
  /** 0..1 del total del periodo. */
  parte: number;
}

export interface RepartoDeUso {
  agentes: ParteDeUso[];
  tareas: ParteDeUso[];
  modelos: ParteDeUso[];
}

const TAREAS: [RegExp, string][] = [
  [/^(meetings\.(specs|cross))$/, "Escribir specs"],
  [/^meetings\.(ingest|project)$/, "Actas"],
  [/^(meetings\.(strategic|prep|chat)|copilot\.(fast|polish|concepts|team))$/, "Juntas en vivo"],
  [/^(chat|tutor)$/, "Conversaciones"],
  [/^cli\.run$/, "Implementar"],
  [/^(task|scheduled|executions\.analysis|office\.queue|cloud\.agent)$/, "Tareas"],
  [/^dictation\./, "Dictado"],
  [/^(english|gym|dojo)\.|^copilot\.(class|correct|practice)$/, "Aprender"],
  [/^(content|composicion)\./, "Crear"],
];

/** La tarea en palabras del dueño. Lo que no encaja es trabajo de fondo. */
export function tareaDeUso(feature: string): string {
  return TAREAS.find(([re]) => re.test(feature))?.[1] ?? "De fondo";
}

/** "claude-opus-5-5[1m]" → "Opus 5.5". Un id de otra forma se muestra tal cual. */
export function nombreDeModelo(id: string): string {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?=$|[-[])/.exec(id);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}` : id;
}

export function repartoDeUso(calls: CallEntry[], runs: SpendEntry[], frentes: Frente[]): RepartoDeUso {
  const agentes = new Map<string | null, number>();
  const tareas = new Map<string, number>();
  const modelos = new Map<string, number>();
  let total = 0;
  const add = <K>(m: Map<K, number>, k: K, usd: number) => m.set(k, (m.get(k) ?? 0) + usd);

  for (const e of calls) {
    if (!e.costUsd) continue;
    total += e.costUsd;
    const tarea = tareaDeUso(e.feature);
    // Una conversación sin proyecto es con el agente general; lo demás sin proyecto no es de nadie.
    const agente =
      frentes.find((f) => f.id === e.frente)?.id ??
      (e.project ? frenteOfProject(frentes, e.project).id : tarea === "Conversaciones" ? FRENTE_GENERAL : null);
    add(agentes, agente, e.costUsd);
    add(tareas, tarea, e.costUsd);
    add(modelos, nombreDeModelo(e.model), e.costUsd);
  }
  for (const r of runs) {
    if (r.source !== "run" || !r.costUsd) continue;
    total += r.costUsd;
    add(agentes, frenteOfProject(frentes, r.project).id, r.costUsd);
    add(tareas, tareaDeUso("cli.run"), r.costUsd);
    // El desglose por modelo puede no sumar el costo del run: se reparte en proporción.
    const known = r.models.reduce((s, m) => s + (m.costUsd ?? 0), 0);
    if (known > 0) for (const m of r.models) add(modelos, nombreDeModelo(m.model), (r.costUsd * (m.costUsd ?? 0)) / known);
    else add(modelos, r.models[0] ? nombreDeModelo(r.models[0].model) : "Sin dato", r.costUsd);
  }

  const partes = <K extends string | null>(m: Map<K, number>, nombre: (k: K) => string): ParteDeUso[] =>
    [...m]
      .filter(([, usd]) => usd > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([id, usd]) => ({ id, nombre: nombre(id), parte: usd / total }));
  return {
    agentes: partes(agentes, (k) => (k === null ? "Sin agente" : (frentes.find((f) => f.id === k)?.nombre ?? k))),
    tareas: partes(tareas, (k) => k),
    modelos: partes(modelos, (k) => k),
  };
}
