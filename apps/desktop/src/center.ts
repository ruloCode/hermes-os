// Encuentra el centro y se queda con la ruta que sirva: al abrir, cuando algo
// falla, al despertar la Mac y cada minuto (volver a casa = volver a la red local).

import { readFileSync, writeFileSync } from "node:fs";
import { agentBase, candidates, isCenter, learn, type CenterConfig, type Health } from "./routes.ts";

const PROBE_MS = 2_500;

async function probe(base: string): Promise<Health | null> {
  try {
    const r = await fetch(`${base}/health`, { signal: AbortSignal.timeout(PROBE_MS) });
    return r.ok ? ((await r.json()) as Health) : null;
  } catch {
    return null;
  }
}

export class Center {
  current: string | null = null;
  searched = false;
  private config: CenterConfig;
  private running: Promise<void> | null = null;

  constructor(private readonly file: string) {
    try {
      const saved = JSON.parse(readFileSync(file, "utf8")) as Partial<CenterConfig>;
      const routes = (Array.isArray(saved.routes) ? saved.routes : []).map((r) => agentBase(String(r)));
      this.config = { machine: saved.machine, routes: routes.filter((r): r is string => !!r) };
    } catch {
      this.config = { routes: [] }; // primera vez
    }
  }

  get known(): boolean {
    return this.config.routes.length > 0;
  }

  /** Prueba todas a la vez y se queda con la primera EN ORDEN que sea el centro. */
  refresh(): Promise<void> {
    this.running ??= (async () => {
      const list = candidates(this.config);
      const answers = await Promise.all(list.map(probe));
      const i = answers.findIndex((h) => isCenter(h, this.config.machine));
      this.current = i === -1 ? null : list[i];
      this.searched = true;
      if (i !== -1) this.save(learn(this.config, answers[i]!, list[i]));
    })().finally(() => (this.running = null));
    return this.running;
  }

  async connect(address: string): Promise<{ ok: boolean; error?: string }> {
    const base = agentBase(address);
    if (!base) return { ok: false, error: "Escribe un nombre .local, una IP de tu red o una dirección de Tailscale." };
    const health = await probe(base);
    if (!health?.ok)
      return {
        ok: false,
        error: "No contestó. Revisa la dirección y que Hermes tenga permiso en Ajustes del Sistema → Privacidad y seguridad → Red local.",
      };
    if (!isCenter(health)) return { ok: false, error: "Ahí hay un Hermes, pero no es el central." };
    this.current = base;
    this.save(learn({ routes: [base] }, health, base));
    return { ok: true };
  }

  private save(next: CenterConfig): void {
    if (JSON.stringify(next) === JSON.stringify(this.config)) return;
    this.config = next;
    try {
      writeFileSync(this.file, JSON.stringify(next, null, 2));
    } catch (err) {
      console.error("[centro] no se pudo guardar la dirección", err);
    }
  }
}
