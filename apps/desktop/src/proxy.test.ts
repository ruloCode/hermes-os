import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { startProxy } from "./proxy.ts";

const portOf = (s: http.Server) => (s.address() as AddressInfo).port;

function get(port: number, path: string, headers: Record<string, string> = {}): Promise<{ status: number; body: string }> {
  return new Promise((ok, fail) => {
    http
      .get({ host: "127.0.0.1", port, path, headers }, (r) => {
        let body = "";
        r.on("data", (d) => (body += d));
        r.on("end", () => ok({ status: r.statusCode ?? 0, body }));
      })
      .on("error", fail);
  });
}

describe("puente local", () => {
  let center: http.Server;
  let proxy: http.Server;
  let base: string | null;
  let failures = 0;

  before(async () => {
    center = http.createServer((req, res) => {
      if (req.url === "/sse") {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write("data: uno\n\n");
        return; // queda abierto
      }
      let body = "";
      req.on("data", (d) => (body += d));
      req.on("end", () => res.end(`${req.method} ${req.url} ${body}`));
    });
    center.on("upgrade", (_req, socket) => {
      socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n");
      socket.on("data", (d) => socket.write(`eco:${d}`));
      socket.on("error", () => undefined);
      socket.on("end", () => socket.end()); // http deja medio abierto lo que se actualizó
    });
    await new Promise<void>((r) => center.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${portOf(center)}`;
    proxy = await startProxy({
      port: 0,
      upstream: () => base,
      offline: (_q, res) => res.writeHead(503).end("sin centro"),
      onFailure: () => failures++,
    });
  });
  after(() => {
    for (const s of [proxy, center]) {
      s.closeAllConnections();
      s.close();
    }
  });

  it("reenvía ruta y consulta", async () => {
    assert.deepEqual(await get(portOf(proxy), "/a?b=1"), { status: 200, body: "GET /a?b=1 " });
  });

  it("entrega un SSE sin esperar a que termine", async () => {
    const first = await new Promise<string>((ok) => {
      const req = http.get({ host: "127.0.0.1", port: portOf(proxy), path: "/sse" }, (r) =>
        r.once("data", (d) => (ok(String(d)), req.destroy())),
      );
      req.on("error", () => undefined);
    });
    assert.equal(first, "data: uno\n\n");
  });

  it("pasa un WebSocket en los dos sentidos", async () => {
    const echo = await new Promise<string>((ok, fail) => {
      const req = http.request({ host: "127.0.0.1", port: portOf(proxy), path: "/ws", headers: { connection: "Upgrade", upgrade: "websocket" } });
      req.on("upgrade", (_r, s) => {
        s.once("data", (d: Buffer) => (ok(String(d)), s.destroy()));
        s.write("hola");
      });
      req.on("error", fail);
      req.end();
    });
    assert.equal(echo, "eco:hola");
  });

  it("rechaza un Host ajeno", async () => {
    assert.equal((await get(portOf(proxy), "/a", { host: "malo.example" })).status, 403);
  });

  it("sin centro, o con el centro caído, contesta la página de conexión", async () => {
    const good = base;
    base = null;
    assert.equal((await get(portOf(proxy), "/")).body, "sin centro");
    base = "http://127.0.0.1:1";
    assert.equal((await get(portOf(proxy), "/")).body, "sin centro");
    assert.equal(failures, 1);
    base = good;
  });
});
