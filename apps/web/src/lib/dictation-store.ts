// La grabación de un dictado, por trozos, en este equipo (IndexedDB). Existe
// para que lo dicho sobreviva a una recarga o a un fallo del reconocimiento; se
// borra al enviar o al descartar. Un solo dictado a la vez.

const DB = "hermes-dictado";
const STORE = "trozos";

export interface DictadoGuardado {
  frente: string;
  /** Segundos hablados. */
  segundos: number;
  mime: string;
  vivo: string;
  ts: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export const putChunk = (n: number, blob: Blob) => tx("readwrite", (s) => s.put(blob, n));
export const putMeta = (meta: DictadoGuardado) => tx("readwrite", (s) => s.put(meta, "meta"));
export const clearDictado = () => tx("readwrite", (s) => s.clear()).catch(() => undefined);

export async function readDictado(): Promise<{ meta: DictadoGuardado; audio: Blob | null } | null> {
  try {
    const meta = (await tx("readonly", (s) => s.get("meta"))) as DictadoGuardado | undefined;
    if (!meta) return null;
    // Las llaves numéricas salen en orden; "meta" es texto y queda fuera del rango.
    const chunks = (await tx("readonly", (s) => s.getAll(IDBKeyRange.bound(0, Number.MAX_SAFE_INTEGER)))) as Blob[];
    return { meta, audio: chunks.length ? new Blob(chunks, { type: meta.mime }) : null };
  } catch {
    return null;
  }
}
