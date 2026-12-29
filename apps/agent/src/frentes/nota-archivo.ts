/**
 * La nota del teléfono como archivo en `00 Inbox`: se escribe antes de llamar a
 * ningún modelo, con el texto tal cual, y no vence.
 */
import { mkdir, open, readdir, rename, unlink } from "node:fs/promises";
import { join } from "node:path";

const INBOX = "00 Inbox";

async function existente(dir: string, id: string): Promise<string | null> {
  const n = (await readdir(dir).catch(() => [] as string[])).find((f) => f.endsWith(`-${id}.md`));
  return n ? join(dir, n) : null;
}

const sello = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)).replace(" ", "-").replace(":", "");

/** Idempotente por id: un reintento reescribe el mismo archivo. */
export async function archivarNota(vault: string, tz: string, n: { id: string; texto: string; creada: string }): Promise<string> {
  const dir = join(vault, INBOX);
  await mkdir(dir, { recursive: true });
  const destino = (await existente(dir, n.id)) ?? join(dir, `${sello(n.creada, tz)}-${n.id}.md`);
  const tmp = `${destino}.tmp`;
  const f = await open(tmp, "w");
  try {
    await f.writeFile(`---\ncapturada: ${n.creada}\norigen: telefono\nid: ${n.id}\n---\n\n${n.texto}\n`, "utf8");
    await f.sync();
  } finally {
    await f.close();
  }
  await rename(tmp, destino);
  return destino;
}

/** «Deshacer» del teléfono. Si ya había una versión guardada, el historial la conserva. */
export async function quitarNota(vault: string, id: string): Promise<void> {
  const f = await existente(join(vault, INBOX), id);
  if (f) await unlink(f);
}
