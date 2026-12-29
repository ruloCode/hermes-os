// Puente local: la ventana siempre abre http://localhost:<puerto> y de ahí se
// reenvía al centro, esté por red local o por Tailscale. Dos razones: Chromium
// solo da micrófono en localhost o https, y cambiar de ruta no recarga la página
// ni pierde lo guardado en ella.

import http from "node:http";
import https from "node:https";
import type { Duplex } from "node:stream";

export interface ProxyOptions {
  port: number;
  /** Base a la que se reenvía ahora mismo; null = sin centro. */
  upstream: () => string | null;
  /** Qué contestar cuando no hay a quién reenviar. */
  offline: (req: http.IncomingMessage, res: http.ServerResponse) => void;
  /** Avisa que el centro no contestó, para buscar otra ruta ya. */
  onFailure?: () => void;
}

export function startProxy(opts: ProxyOptions): Promise<http.Server> {
  // Con otro Host, una página ajena podría apuntar su dominio a 127.0.0.1 y leer Hermes.
  const hosts = () => {
    const port = (server.address() as { port: number } | null)?.port ?? opts.port;
    return [`localhost:${port}`, `127.0.0.1:${port}`];
  };

  const forward = (req: http.IncomingMessage, base: string) => {
    const target = new URL(req.url ?? "/", base);
    const lib = target.protocol === "https:" ? https : http;
    return lib.request(
      { protocol: target.protocol, hostname: target.hostname, port: target.port, path: req.url, method: req.method, headers: { ...req.headers, host: target.host } },
    );
  };

  const server = http.createServer((req, res) => {
    if (!hosts().includes(req.headers.host ?? "")) return void res.writeHead(403).end();
    const base = opts.upstream();
    if (!base) return opts.offline(req, res);
    const up = forward(req, base);
    up.on("response", (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
      r.on("error", () => res.destroy());
    });
    up.on("error", () => {
      if (res.destroyed) return;
      opts.onFailure?.();
      if (res.headersSent) res.destroy();
      else opts.offline(req, res);
    });
    // Cerrar la pestaña o un SSE corta también el lado del centro.
    res.on("close", () => up.destroy());
    req.pipe(up);
  });

  server.on("upgrade", (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    const base = opts.upstream();
    if (!base || !hosts().includes(req.headers.host ?? "")) return void socket.destroy();
    const up = forward(req, base);
    up.on("upgrade", (r, upSocket, upHead) => {
      const lines = [`HTTP/1.1 101 ${r.statusMessage ?? "Switching Protocols"}`];
      for (let i = 0; i < r.rawHeaders.length; i += 2) lines.push(`${r.rawHeaders[i]}: ${r.rawHeaders[i + 1]}`);
      socket.write(`${lines.join("\r\n")}\r\n\r\n`);
      if (upHead.length) socket.write(upHead);
      if (head.length) upSocket.write(head);
      upSocket.pipe(socket).pipe(upSocket);
      upSocket.on("error", () => socket.destroy());
      socket.on("error", () => upSocket.destroy());
      upSocket.on("close", () => socket.destroy());
      socket.on("close", () => upSocket.destroy());
    });
    // El centro rechazó el WebSocket (401, 404): se cierra, el cliente reintenta.
    up.on("response", (r) => {
      socket.end(`HTTP/1.1 ${r.statusCode ?? 502} ${r.statusMessage ?? ""}\r\nConnection: close\r\n\r\n`);
      r.resume();
    });
    up.on("error", () => {
      opts.onFailure?.();
      socket.destroy();
    });
    socket.on("error", () => up.destroy());
    up.end();
  });

  // Subidas de audio largas y SSE de horas: sin tope de tiempo por petición.
  server.requestTimeout = 0;
  return new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(opts.port, "127.0.0.1", () => ok(server));
  });
}
