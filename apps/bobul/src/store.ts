/** Un archivo por niño, solo en esta Mac. No se guarda audio. */
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Progress } from "./challenges.ts";
import type { Story } from "./story.ts";

export const HOME = process.env.BOBUL_HOME || join(homedir(), ".hermes-os", "bobul");
const DIR = join(HOME, "ninos");
export type Child = {
  id: string; name: string; age: number; animal: string; created: string;
  likes: Record<string, string>;
  progress: Progress;
  /** shared = lo dijeron jugando juntos: no se sabe cuál de los dos. */
  /** Avance de «Jugar juntos»: es de los dos, porque no se sabe quién respondió. */
  together?: Progress;
  questions: { at: string; text: string; shared?: boolean }[];
  alerts: { at: string; text: string; shared?: boolean }[];
  visits: number;
};
mkdirSync(DIR, { recursive: true, mode: 0o700 });
const file = (id: string) => join(DIR, `${id}.json`);
const valid = (id: string) => /^[0-9a-f-]{36}$/.test(id);

/** Un solo objeto por niño: dos turnos que se cruzan no se pisan el avance. */
const live = new Map<string, Child>();
export function load(id: string): Child | null {
  if (!valid(id)) return null;
  const kept = live.get(id);
  if (kept) return kept;
  try {
    const c = JSON.parse(readFileSync(file(id), "utf8")) as Child;
    live.set(id, c);
    return c;
  } catch { return null; }
}
export function save(c: Child): void {
  const tmp = `${file(c.id)}.tmp`;
  writeFileSync(tmp, JSON.stringify(c, null, 1), { mode: 0o600 });
  renameSync(tmp, file(c.id));
}
export function list(): Child[] {
  return readdirSync(DIR).filter((f) => f.endsWith(".json")).map((f) => load(f.slice(0, -5)))
    .filter((c): c is Child => !!c).sort((a, b) => a.created.localeCompare(b.created));
}
export function create(name: string, age: number, animal: string): Child {
  const c: Child = { id: randomUUID(), name, age, animal, created: new Date().toISOString(), likes: {}, progress: {}, questions: [], alerts: [], visits: 0 };
  save(c);
  return c;
}
export function remove(id: string): boolean {
  if (!valid(id)) return false;
  live.delete(id);
  rmSync(file(id), { force: true });
  for (const f of tales()) if (readTale(f)?.ids.includes(id)) rmSync(join(TALES, f), { force: true });
  return true;
}

/** Los cuentos: uno en curso por pareja (`<ids>.json`) y los terminados, con su fecha. */
const TALES = join(HOME, "cuentos");
mkdirSync(TALES, { recursive: true, mode: 0o700 });
const tales = () => readdirSync(TALES).filter((f) => f.endsWith(".json"));
function readTale(f: string): Story | null {
  try { return JSON.parse(readFileSync(join(TALES, f), "utf8")) as Story; } catch { return null; }
}
const current = (ids: string[]) => `${ids.join("+")}.json`;
export const openStory = (ids: string[]): Story | null => readTale(current(ids));
export function saveStory(s: Story): void {
  const name = s.finished ? `${s.finished.replace(/[:.]/g, "-")}.json` : current(s.ids);
  writeFileSync(join(TALES, `${name}.tmp`), JSON.stringify(s, null, 1), { mode: 0o600 });
  renameSync(join(TALES, `${name}.tmp`), join(TALES, name));
  if (s.finished) rmSync(join(TALES, current(s.ids)), { force: true });
}
export const lastStory = (): Story | null => tales().map(readTale).filter((s): s is Story => !!s?.finished).sort((a, b) => b.finished!.localeCompare(a.finished!))[0] ?? null;
