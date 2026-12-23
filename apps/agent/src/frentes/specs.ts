/** Las specs que Hermes escribió y esperan al dueño (~/.hermes-os/specs/<frente>.json). */
import { join } from "node:path";
import type { FrenteSpec } from "@hermes/shared";
import { HERMES_DIR, readJson, writeJson } from "./store.js";

const file = (frente: string) => join(HERMES_DIR, "specs", `${frente}.json`);
let chain: Promise<unknown> = Promise.resolve();

export const listSpecs = (frente: string) => readJson<FrenteSpec[]>(file(frente), []);
export const getSpec = async (frente: string, id: string) => (await listSpecs(frente)).find((s) => s.id === id);

/** Agrega o reemplaza (misma id) sin perder escrituras simultáneas. */
export function saveSpecs(frente: string, specs: FrenteSpec[]): Promise<void> {
  const run = chain.then(async () => {
    const cur = await listSpecs(frente);
    const ids = new Set(specs.map((s) => s.id));
    await writeJson(file(frente), [...cur.filter((s) => !ids.has(s.id)), ...specs]);
  });
  chain = run.catch(() => undefined);
  return run;
}

export async function patchSpec(frente: string, id: string, patch: Partial<FrenteSpec>): Promise<FrenteSpec | null> {
  const spec = await getSpec(frente, id);
  if (!spec) return null;
  const next = { ...spec, ...patch };
  await saveSpecs(frente, [next]);
  return next;
}
