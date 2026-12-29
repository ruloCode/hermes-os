/**
 * Una vez: pasa los recuerdos de la última exportación de la base (y los que solo
 * están en el índice) al archivo local. Repetirlo no duplica.
 *
 *   pnpm --filter @hermes/agent exec tsx scripts/importar-recuerdos.ts
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { HERMES_HOME } from "../src/home.js";
import { guardarRecuerdo, leerRecuerdos, type Recuerdo } from "../src/memoria/recuerdos.js";
import { getIndex } from "../src/memoria/service.js";

const ya = new Set((await leerRecuerdos()).map((r) => r.id));
let deCopia = 0;
let deIndice = 0;
const backups = join(HERMES_HOME, "backups");
for (const c of (await readdir(backups)).filter((n) => n.startsWith("supabase-")).sort().reverse()) {
  const raw = await readFile(join(backups, c, "memories.ndjson"), "utf8").catch(() => "");
  for (const l of raw.split("\n").filter((x) => x.trim())) {
    const { embedding: _e, session_id: _s, use_count: _u, last_used_at: _l, ...r } = JSON.parse(l);
    if (ya.has(r.id) || !r.content) continue;
    await guardarRecuerdo({ ...r, tags: r.tags ?? [], importance: r.importance ?? 3 } as Recuerdo);
    ya.add(r.id);
    deCopia++;
  }
}
const idx = await getIndex();
const partes = new Map<string, typeof idx.docs>();
for (const d of idx.docs) if (d.source === "memory" && !ya.has(d.ref)) partes.set(d.ref, [...(partes.get(d.ref) ?? []), d]);
for (const [id, trozos] of partes) {
  trozos.sort((a, b) => a.chunk - b.chunk);
  const content = trozos.map((t, i) => (i ? t.text.slice(150) : t.text)).join("");
  const d = trozos[0]!;
  await guardarRecuerdo({ id, type: d.kind ?? "agent", content, summary: d.title, project_slug: d.project, tags: [], importance: d.importance ?? 3, source: "indice", machine: "", created_at: d.createdAt });
  deIndice++;
}
console.log(`recuerdos en archivo: ${(await leerRecuerdos()).length} (de la exportación ${deCopia}, del índice ${deIndice})`);
