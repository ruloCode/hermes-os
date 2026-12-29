/**
 * Copia diaria de lo que no se puede rehacer: notas, estado de Hermes y
 * conversaciones. Se guarda en el equipo y, si hay un segundo disco montado
 * (HERMES_BACKUP_DISK), también allí. Sin secretos ni cosas que se descargan o
 * se regeneran. Solo cuenta una copia que se pudo leer y trae todas las notas.
 *
 * Sin cifrar: cifrarla pide una llave que el dueño guarde fuera de línea.
 */
import { execFile } from "node:child_process";
import { chmod, copyFile, cp, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import { HERMES_HOME } from "../home.js";

const run = promisify(execFile);
const CADA_MS = 20 * 60 * 60_000;
const GUARDAR = 7;
/** Pesados y que no cambian: al segundo disco van una vez cada archivo, no dentro de cada copia. */
const FIJOS = ["audio-juntas", "backups"];
const FUERA = ["models", "secrets", "logs", "repos", "bobul", "chrome-hermes", ...FIJOS];

export interface EstadoCopia {
  ultima: string | null;
  notas: number;
  enDisco: string | null;
  error: string | null;
}

export interface CopiaOpciones {
  home?: string;
  vault: string;
  dataDir: string;
  destino?: string;
  disco?: string;
  ahora?: number;
}

const estadoPath = (home: string) => join(home, "copias.json");

export async function estadoCopia(home = HERMES_HOME): Promise<EstadoCopia> {
  const vacio = { ultima: null, notas: 0, enDisco: null, error: null };
  try {
    return { ...vacio, ...JSON.parse(await readFile(estadoPath(home), "utf8")) };
  } catch {
    return vacio;
  }
}

async function contarNotas(dir: string): Promise<number> {
  let n = 0;
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.isDirectory()) n += await contarNotas(join(dir, e.name));
    else if (e.name.endsWith(".md")) n++;
  }
  return n;
}

async function copias(dir: string): Promise<string[]> {
  return (await readdir(dir).catch(() => [])).filter((f) => /^\d{4}-\d{2}-\d{2}-\d{4}\.tgz$/.test(f)).sort();
}

async function crear(o: Required<Omit<CopiaOpciones, "disco">>): Promise<{ archivo: string; notas: number }> {
  await mkdir(o.destino, { recursive: true, mode: 0o700 });
  const nombre = `${new Date(o.ahora).toISOString().slice(0, 16).replace("T", "-").replace(":", "")}.tgz`;
  const archivo = join(o.destino, nombre);
  const tmp = `${archivo}.tmp`;
  const h = basename(o.home);
  const antes = await contarNotas(o.vault);
  try {
    await run("tar", [
      "czf", tmp,
      ...FUERA.map((f) => `--exclude=${h}/${f}`), "--exclude=*venv*",
      "-C", dirname(o.home), h,
      "-C", dirname(o.vault), basename(o.vault),
      "-C", dirname(o.dataDir), basename(o.dataDir),
    ]);
    const { stdout } = await run("tar", ["tzf", tmp], { maxBuffer: 256 * 1024 * 1024 });
    const notas = stdout.split("\n").filter((l) => l.startsWith(`${basename(o.vault)}/`) && l.endsWith(".md")).length;
    if (notas < antes) throw new Error(`la copia trae ${notas} notas de ${antes}`);
    await chmod(tmp, 0o600);
    await rename(tmp, archivo);
    return { archivo, notas };
  } finally {
    await rm(tmp, { force: true });
  }
}

/** Crea la copia si toca y la lleva al segundo disco si está montado. */
export async function copiar(opts: CopiaOpciones): Promise<string | null> {
  const o = { home: HERMES_HOME, destino: join(homedir(), "Documents", "copias-hermes"), ahora: Date.now(), ...opts };
  const estado = await estadoCopia(o.home);
  let hecho: string | null = null;
  try {
    const hay = await copias(o.destino);
    if (!estado.ultima || o.ahora - Date.parse(estado.ultima) >= CADA_MS || !hay.length) {
      const c = await crear(o);
      estado.ultima = new Date(o.ahora).toISOString();
      estado.notas = c.notas;
      hecho = `copia con ${c.notas} notas`;
    }
    const nueva = (await copias(o.destino)).at(-1);
    // El disco cuenta como montado solo si su carpeta raíz existe: nunca se crea /Volumes/<nombre>.
    if (o.disco && nueva && (await stat(dirname(o.disco)).catch(() => null))) {
      await mkdir(o.disco, { recursive: true });
      for (const f of FIJOS) {
        if (await stat(join(o.home, f)).catch(() => null)) await cp(join(o.home, f), join(o.disco, f), { recursive: true, force: false });
      }
      if (!(await copias(o.disco)).includes(nueva)) {
        const final = join(o.disco, nueva);
        await copyFile(join(o.destino, nueva), `${final}.tmp`);
        if ((await stat(`${final}.tmp`)).size !== (await stat(join(o.destino, nueva))).size) throw new Error("la copia del disco quedó incompleta");
        await rename(`${final}.tmp`, final);
        hecho = `${hecho ?? "copia"} · también en el segundo disco`;
      }
      estado.enDisco = nueva;
    }
    for (const dir of [o.destino, ...(o.disco && estado.enDisco ? [o.disco] : [])]) {
      for (const viejo of (await copias(dir)).slice(0, -GUARDAR)) await rm(join(dir, viejo), { force: true });
    }
    estado.error = null;
  } catch (err) {
    estado.error = (err as Error).message.slice(0, 300);
    throw err;
  } finally {
    await writeFile(estadoPath(o.home), JSON.stringify(estado));
  }
  return hecho;
}
