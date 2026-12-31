import type { Context, Hono } from "hono";
import { BadInput, addPending, addWish, closeWish, financeHome, pay, removePending, saveDebt, setPace } from "./debts.js";

/** Deudas, pendientes y la pantalla de Finanzas. Un dato inválido es 400 con el motivo; lo demás, 500. */
export function mountDebtRoutes(app: Hono): void {
  const run = async (c: Context, fn: (body: Record<string, unknown>) => Promise<unknown>) => {
    const raw: unknown = await c.req.json().catch(() => ({}));
    try {
      return c.json((await fn((raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>)) ?? { ok: true });
    } catch (e) {
      if (!(e instanceof BadInput)) console.error("[finance] deudas:", (e as Error).message);
      return c.json({ error: (e as Error).message }, e instanceof BadInput ? 400 : 500);
    }
  };
  app.get("/finance/home", (c) => run(c, () => financeHome()));
  app.post("/finance/debts", (c) => run(c, (b) => saveDebt(null, b)));
  app.post("/finance/debts/:id", (c) => run(c, (b) => saveDebt(c.req.param("id")!, b)));
  app.post("/finance/debts/:id/pay", (c) => run(c, (b) => pay("debt", c.req.param("id")!, b)));
  app.post("/finance/pending", (c) => run(c, addPending));
  app.post("/finance/pending/:id/pay", (c) => run(c, (b) => pay("bill", c.req.param("id")!, b)));
  app.delete("/finance/pending/:id", (c) => run(c, async () => ({ ok: await removePending(c.req.param("id")!) })));
  app.post("/finance/wishes", (c) => run(c, (b) => addWish(b)));
  app.post("/finance/wishes/:id", (c) => run(c, (b) => closeWish(c.req.param("id")!, b.result)));
  app.post("/finance/pace", (c) => run(c, (b) => setPace(b.monthly, b.start)));
}
