/** Un servicio con OAuth (registro, PKCE, renovación) y MCP por HTTP, para las pruebas y el ensayo. */
import { createHash, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

async function cuerpo(req: IncomingMessage): Promise<string> {
  let s = "";
  for await (const x of req) s += x;
  return s;
}

export async function servicioFalso(puerto = 0) {
  const estado = { acceso: "", renovar: "", venceS: 3600, renovaciones: 0, escrito: [] as unknown[] };
  const codigos = new Map<string, { reto: string; vuelve: string }>();
  let base = "";
  const http = createServer(async (req, res) => {
    const u = new URL(req.url ?? "/", base);
    const json = (n: number, b: unknown, h: Record<string, string> = {}) => res.writeHead(n, { "Content-Type": "application/json", ...h }).end(JSON.stringify(b));
    const emitir = () => {
      estado.acceso = randomUUID();
      estado.renovar = randomUUID();
      json(200, { access_token: estado.acceso, refresh_token: estado.renovar, token_type: "bearer", expires_in: estado.venceS });
    };
    if (u.pathname.startsWith("/.well-known/oauth-protected-resource")) return json(200, { resource: `${base}/mcp`, authorization_servers: [base] });
    if (u.pathname.startsWith("/.well-known/oauth-authorization-server")) {
      return json(200, {
        issuer: base,
        authorization_endpoint: `${base}/authorize`,
        token_endpoint: `${base}/token`,
        registration_endpoint: `${base}/register`,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
      });
    }
    if (u.pathname === "/register") return json(201, { ...JSON.parse(await cuerpo(req)), client_id: "hermes-1" });
    if (u.pathname === "/authorize") {
      const code = randomUUID();
      const vuelve = u.searchParams.get("redirect_uri")!;
      codigos.set(code, { reto: u.searchParams.get("code_challenge")!, vuelve });
      return res.writeHead(302, { Location: `${vuelve}?code=${code}&state=${encodeURIComponent(u.searchParams.get("state") ?? "")}` }).end();
    }
    if (u.pathname === "/token") {
      const p = new URLSearchParams(await cuerpo(req));
      if (p.get("grant_type") === "refresh_token") {
        if (!estado.renovar || p.get("refresh_token") !== estado.renovar) return json(400, { error: "invalid_grant" });
        estado.renovaciones++;
        return emitir();
      }
      const c = codigos.get(p.get("code") ?? "");
      codigos.delete(p.get("code") ?? "");
      const reto = createHash("sha256").update(p.get("code_verifier") ?? "").digest("base64url");
      if (!c || c.reto !== reto || c.vuelve !== p.get("redirect_uri")) return json(400, { error: "invalid_grant" });
      return emitir();
    }
    if (u.pathname !== "/mcp") return json(404, {});
    if (!estado.acceso || req.headers.authorization !== `Bearer ${estado.acceso}`) {
      return json(401, { error: "invalid_token" }, { "WWW-Authenticate": `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource"` });
    }
    if (req.method !== "POST") return res.writeHead(405).end();
    const mcp = new McpServer({ name: "falso", version: "1" }, { capabilities: { tools: {} } });
    mcp.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        { name: "buscar", title: "Buscar páginas", description: "Busca en las páginas.", inputSchema: { type: "object", properties: { q: { type: "string" } } }, annotations: { readOnlyHint: true } },
        { name: "crear", title: "Crear página", description: "Crea una página.", inputSchema: { type: "object", properties: { titulo: { type: "string" } }, required: ["titulo"] } },
      ],
    }));
    mcp.server.setRequestHandler(CallToolRequestSchema, async (r) => {
      if (r.params.name === "crear") estado.escrito.push(r.params.arguments);
      return { content: [{ type: "text", text: r.params.name === "crear" ? "Página creada." : "Hay 3 páginas." }] };
    });
    const t = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => void mcp.close());
    await mcp.connect(t);
    await t.handleRequest(req, res, JSON.parse(await cuerpo(req)));
  });
  await new Promise<void>((ok) => http.listen(puerto, "127.0.0.1", ok));
  base = `http://127.0.0.1:${(http.address() as { port: number }).port}`;
  return {
    url: `${base}/mcp`,
    estado,
    revocar: () => Object.assign(estado, { acceso: "", renovar: "" }),
    cerrar: () => new Promise<void>((ok) => (http.close(() => ok()), http.closeAllConnections())),
  };
}
