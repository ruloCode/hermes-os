/**
 * Aparatos vinculados: cada teléfono entra con SU permiso, no con la llave de
 * Hermes ni con Supabase. Se da con un código de un solo uso que el dueño ve en
 * la web, y se quita ahí mismo. En disco solo queda la huella del permiso.
 */
import { createHash, createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export interface Aparato { id: string; nombre: string; creadoAt: number; vistoAt: number }
type Guardado = Aparato & { huella: string };

export const CODIGO_MS = 10 * 60_000;
const INTENTOS = 5;
const MAX_APARATOS = 20;
/** Sin 0/O ni 1/I/L: se dicta y se copia a mano. */
const LETRAS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const huella = (s: string) => createHash("sha256").update(s).digest("hex");
export const limpiarCodigo = (s: unknown) => (typeof s === "string" ? s.toUpperCase().replace(/[^A-Z0-9]/g, "") : "");

export class Aparatos {
  private codigo: { huella: string; hasta: number; intentos: number } | null = null;
  private lista: Promise<Guardado[]> | null = null;
  private cola: Promise<unknown> = Promise.resolve();

  constructor(private readonly archivo = join(homedir(), ".hermes-os", "aparatos.json")) {}

  private leer(): Promise<Guardado[]> {
    return (this.lista ??= readFile(this.archivo, "utf8").then(
      (t) => JSON.parse(t) as Guardado[],
      (e: NodeJS.ErrnoException) => {
        if (e.code === "ENOENT") return [];
        this.lista = null;
        throw e;
      },
    ));
  }

  private cambiar<T>(x: (l: Guardado[]) => [Guardado[], T]): Promise<T> {
    const r = this.cola.then(async () => {
      const [nueva, dato] = x(await this.leer());
      await mkdir(dirname(this.archivo), { recursive: true });
      const tmp = `${this.archivo}.${process.pid}.tmp`;
      await writeFile(tmp, JSON.stringify(nueva, null, 2), { mode: 0o600 });
      await rename(tmp, this.archivo);
      this.lista = Promise.resolve(nueva);
      return dato;
    });
    this.cola = r.catch(() => {});
    return r;
  }

  /** Un código a la vez: pedir otro deja sin efecto al anterior. */
  nuevoCodigo(ahora = Date.now()): { codigo: string; hasta: number } {
    const codigo = Array.from({ length: 8 }, () => LETRAS[randomInt(LETRAS.length)]).join("");
    this.codigo = { huella: huella(codigo), hasta: ahora + CODIGO_MS, intentos: 0 };
    return { codigo, hasta: this.codigo.hasta };
  }

  async canjear(codigo: unknown, nombre: unknown, ahora = Date.now()): Promise<{ token: string } | { error: string }> {
    const c = this.codigo;
    if (!c || c.hasta <= ahora) return { error: "Ese código ya venció. Pide otro en Hermes." };
    if (huella(limpiarCodigo(codigo)) !== c.huella) {
      if (++c.intentos >= INTENTOS) this.codigo = null;
      return { error: "Ese código no es. Revísalo o pide otro." };
    }
    this.codigo = null;
    const token = `hap_${randomBytes(32).toString("base64url")}`;
    const limpio = (typeof nombre === "string" ? nombre : "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 60) || "Teléfono";
    await this.cambiar((l) => [[...l.slice(-(MAX_APARATOS - 1)), { id: randomUUID(), nombre: limpio, creadoAt: ahora, vistoAt: ahora, huella: huella(token) }], null]);
    return { token };
  }

  async vale(token: string, ahora = Date.now()): Promise<boolean> {
    if (!token.startsWith("hap_")) return false;
    const h = huella(token);
    const a = (await this.leer()).find((x) => x.huella === h);
    if (!a) return false;
    // La última vez se anota de a hora: no hace falta escribir en cada pedido.
    if (ahora - a.vistoAt > 3600_000) await this.cambiar((l) => [l.map((x) => (x.id === a.id ? { ...x, vistoAt: ahora } : x)), null]);
    return true;
  }

  /**
   * Demuestra a un teléfono vinculado que esta es SU Mac, sin que él mande su
   * permiso: una firma del reto y de la dirección por cada aparato (él reconoce la
   * suya). La dirección va firmada para que otro equipo del wifi no pueda pasar
   * nuestra respuesta como propia.
   */
  async pruebas(reto: string, url: string): Promise<string[]> {
    if (!/^[0-9a-f]{32}$/.test(reto)) return [];
    return (await this.leer()).map((a) => createHmac("sha256", a.huella).update(`hermes-aqui|${reto}|${url}`).digest("hex"));
  }

  async todos(): Promise<Aparato[]> {
    return (await this.leer()).map(({ huella: _, ...a }) => a);
  }

  quitar(id: string): Promise<boolean> {
    return this.cambiar((l) => { const n = l.filter((a) => a.id !== id); return [n, n.length < l.length]; });
  }
}

export const aparatos = new Aparatos();
