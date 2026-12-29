import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { Adjunto } from "@hermes/shared";
import { abrirAdjunto } from "../frentes/adjuntos.js";
import { generarImagenes, probarFal, type PedidoImagen } from "./fal.js";
import { IMAGENES_POR_TURNO, abrirTurno, crearImagen } from "./imagenes.js";
import { PermisoRechazado } from "./registro.js";

const pedido = (x: Partial<PedidoImagen> = {}): PedidoImagen => ({ descripcion: "una taza", nombre: "taza", formato: "1:1", cantidad: 1, referencias: [], ...x });
const adj = (id: string): Adjunto => ({ id, nombre: "taza.jpg", tipo: "imagen", mime: "image/jpeg", bytes: 4 });
const JPG = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0);
const COLA = "https://queue.fal.run/x/requests/1";
type Visto = { url: string; method: string; llave: string | null; body?: Record<string, unknown> };

/** fal de mentira: encola, dice «en curso» una vez y entrega. */
function falso(o: { statusUrl?: string; siempreEnCurso?: boolean } = {}) {
  const vistos: Visto[] = [];
  let consultas = 0;
  const f = (async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u);
    vistos.push({ url, method: init?.method ?? "GET", llave: new Headers(init?.headers).get("authorization"), ...(typeof init?.body === "string" ? { body: JSON.parse(init.body) } : {}) });
    init?.signal?.throwIfAborted();
    if (init?.method === "POST") return Response.json({ status_url: o.statusUrl ?? `${COLA}/status`, response_url: COLA, cancel_url: `${COLA}/cancel` });
    if (url.endsWith("/status")) return Response.json({ status: o.siempreEnCurso || !consultas++ ? "IN_PROGRESS" : "COMPLETED" });
    if (url === COLA) return Response.json({ images: [{ url: "https://media.example/1.jpg" }] });
    return new Response(JPG);
  }) as typeof fetch;
  return { f, vistos };
}

describe("imágenes con fal", () => {
  it("crea, edita sobre una de la conversación y no manda la llave al bajar", async () => {
    const home = mkdtempSync(join(tmpdir(), "hermes-img-"));
    try {
      const { f, vistos } = falso();
      const [a] = await generarImagenes("k", "f1", pedido(), { fetch: f, esperaMs: 1, home });
      assert.deepEqual(new Uint8Array((await abrirAdjunto("f1", a.id, home))!.bytes), JPG);
      assert.equal(vistos.find((v) => v.url.includes("media.example"))?.llave, null);
      const otra = falso();
      await generarImagenes("k", "f1", pedido({ referencias: [a.id] }), { fetch: otra.f, esperaMs: 1, home });
      assert.match(otra.vistos[0].url, /\/edit$/);
      assert.match((otra.vistos[0].body?.image_urls as string[])[0], /^data:image\/jpeg;base64,/);
      // Una imagen de otro agente no existe aquí.
      await assert.rejects(generarImagenes("k", "f2", pedido({ referencias: [a.id] }), { fetch: otra.f, home }), /no está en esta conversación/);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it("no sigue direcciones fuera de fal y al detener cancela el pedido", async () => {
    const mala = falso({ statusUrl: "https://otro.example/status" });
    await assert.rejects(generarImagenes("k", "f1", pedido(), { fetch: mala.f }), /no es válida/);
    assert.equal(mala.vistos.length, 1);
    const { f, vistos } = falso({ siempreEnCurso: true });
    const c = new AbortController();
    setTimeout(() => c.abort(), 20);
    await assert.rejects(generarImagenes("k", "f1", pedido(), { fetch: f, esperaMs: 5, signal: c.signal }));
    assert.ok(vistos.some((v) => v.method === "PUT" && v.url.endsWith("/cancel")));
  });

  it("una llave rechazada pide arreglo", async () => {
    await assert.rejects(probarFal("k", (async () => new Response("", { status: 401 })) as typeof fetch), PermisoRechazado);
  });

  it("entrega al turno abierto, con tope, y no gasta sin turno ni sin llave", async () => {
    let llamadas = 0;
    let refs: string[] = [];
    const generar = async (_k: string, _f: string, p: PedidoImagen) => {
      llamadas++;
      refs = p.referencias;
      return Array.from({ length: p.cantidad }, (_, i) => adj(`a${i}`));
    };
    const o = { generar, llave: "k" };
    assert.equal((await crearImagen("f1", pedido(), o)).error, true);
    const vistas: string[] = [];
    const t = abrirTurno("f1", (a) => vistas.push(a.id));
    assert.equal((await crearImagen("f1", pedido(), { generar, llave: null })).error, true);
    assert.equal((await crearImagen("f2", pedido(), o)).error, true);
    assert.equal(llamadas, 0);
    const id = "11111111-2222-3333-4444-555555555555";
    assert.equal((await crearImagen("f1", pedido({ cantidad: 4, referencias: [`/x/${id}/archivo/a.jpg`] }), o)).error, false);
    assert.deepEqual(refs, [id]);
    assert.equal((await crearImagen("f1", pedido({ cantidad: 4 }), o)).error, false);
    assert.equal((await crearImagen("f1", pedido(), o)).error, true);
    assert.equal(vistas.length, IMAGENES_POR_TURNO);
    assert.equal(t.cerrar().length, IMAGENES_POR_TURNO);
    assert.equal((await crearImagen("f1", pedido(), o)).error, true);
  });
});
