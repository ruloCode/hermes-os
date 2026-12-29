/** `/aparatos*`: pedir un código, canjearlo desde el teléfono, ver y quitar aparatos. */
import type { Hono } from "hono";
import { enNube } from "../nube/modo.js";
import { aparatos } from "./aparatos.js";

/** Lo único que se puede pedir sin permiso: cambiar un código por uno. */
export const esCanje = (method: string, path: string): boolean => method === "POST" && path === "/aparatos/canje";

/** Un aparato usa Hermes, pero no da ni quita permisos a otros. */
export const aparatoPuede = (path: string): boolean => !/^\/aparatos(\/|$)/.test(path);

export function mountAparatosRoutes(app: Hono): void {
  app.get("/aparatos", async (c) => c.json({ ok: true, aparatos: await aparatos.todos() }));
  app.post("/aparatos/codigo", (c) => c.json({ ok: true, ...aparatos.nuevoCodigo() }));
  app.post("/aparatos/canje", async (c) => {
    const b = (await c.req.json().catch(() => ({}))) as { codigo?: unknown; nombre?: unknown };
    const r = await aparatos.canjear(b.codigo, b.nombre);
    return "error" in r ? c.json({ error: r.error }, 403) : c.json({ ok: true, token: r.token, nube: enNube() });
  });
  app.delete("/aparatos/:id", async (c) => c.json({ ok: await aparatos.quitar(c.req.param("id")) }));
}
