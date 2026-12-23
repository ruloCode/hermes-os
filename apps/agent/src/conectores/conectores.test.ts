import assert from "node:assert/strict";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { almacenEnDisco, crearGoogleAuth, GOOGLE_SCOPES, PermisoGoogleVencido, type AlmacenToken } from "../google-auth.js";
import { crearConsentimiento } from "./google-consentimiento.js";
import { crearRegistro, FRENO_MS, PermisoRechazado, type Conector } from "./registro.js";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const enMemoria = (t: string): AlmacenToken & { t: string } => ({
  t,
  leer() {
    return this.t;
  },
  guardar(n) {
    this.t = n;
  },
});
const auth = (almacen: AlmacenToken, responder: (p: URLSearchParams) => Response | Promise<Response>) => {
  const pedidos: URLSearchParams[] = [];
  const a = crearGoogleAuth({
    clientId: "c",
    clientSecret: "s",
    almacen,
    fetch: (async (_u: unknown, init?: RequestInit) => {
      const p = init?.body as URLSearchParams;
      pedidos.push(p);
      return responder(p);
    }) as typeof fetch,
  });
  return { a, pedidos };
};

describe("permiso de Google", () => {
  it("rechazado: no se vuelve a pedir hasta reconectar", async () => {
    const almacen = enMemoria("viejo");
    const { a, pedidos } = auth(almacen, (p) =>
      p.get("grant_type") === "authorization_code"
        ? json(200, { access_token: "x", refresh_token: "nuevo" })
        : p.get("refresh_token") === "nuevo"
          ? json(200, { access_token: "bueno", expires_in: 3600 })
          : json(400, { error: "invalid_grant" }),
    );
    for (let i = 0; i < 5; i++) await assert.rejects(a.accessToken(), PermisoGoogleVencido);
    assert.equal(pedidos.length, 1);
    await a.canjear("codigo", "http://localhost/cb");
    assert.equal(almacen.t, "nuevo");
    assert.equal(await a.accessToken(), "bueno");
  });

  it("un fallo pasajero sí se reintenta", async () => {
    let n = 0;
    const { a } = auth(enMemoria("t"), () => (n++ ? json(200, { access_token: "ok" }) : json(503, {})));
    await assert.rejects(a.accessToken(), (e: Error) => !(e instanceof PermisoGoogleVencido));
    assert.equal(await a.accessToken(), "ok");
  });

  it("varias consultas a la vez piden un solo token", async () => {
    const { a, pedidos } = auth(enMemoria("t"), () => json(200, { access_token: "ok", expires_in: 3600 }));
    await Promise.all([a.accessToken(), a.accessToken(), a.accessToken()]);
    await a.accessToken();
    assert.equal(pedidos.length, 1);
  });

  it("el rechazo tardío del permiso viejo no tumba el nuevo", async () => {
    let soltar!: (r: Response) => void;
    const { a } = auth(enMemoria("viejo"), (p) =>
      p.get("grant_type") === "authorization_code"
        ? json(200, { refresh_token: "nuevo" })
        : p.get("refresh_token") === "viejo"
          ? new Promise<Response>((r) => (soltar = r))
          : json(200, { access_token: "bueno" }),
    );
    const tarde = assert.rejects(a.accessToken());
    await a.canjear("c", "r");
    soltar(json(400, { error: "invalid_grant" }));
    await tarde;
    assert.equal(await a.accessToken(), "bueno");
  });

  it("dice qué permiso falta", async () => {
    const { a } = auth(enMemoria("t"), () => json(200, { access_token: "ok", scope: GOOGLE_SCOPES[0].scope }));
    await a.accessToken();
    assert.ok(a.faltantes().includes("leer el correo"));
    assert.ok(!a.faltantes().includes("el calendario"));
  });

  it("se guarda con permisos 600 y manda sobre el .env", () => {
    const dir = mkdtempSync(join(tmpdir(), "hermes-google-"));
    try {
      const path = join(dir, "secrets", "google.json");
      const al = almacenEnDisco(path, "del-env");
      assert.equal(al.leer(), "del-env");
      al.guardar("guardado");
      assert.equal(al.leer(), "guardado");
      assert.equal(statSync(path).mode & 0o777, 0o600);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});

const puertoLibre = () =>
  new Promise<number>((ok) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address() as { port: number };
      s.close(() => ok(port));
    });
  });

describe("autorizar en el navegador", () => {
  it("rechaza un callback ajeno y acepta el propio, una vez", async () => {
    const puerto = await puertoLibre();
    const codigos: string[] = [];
    let fin!: (e: string | null) => void;
    const termino = new Promise<string | null>((r) => (fin = r));
    const f = crearConsentimiento({ clientId: "c", puerto, canjear: async (c) => void codigos.push(c), alTerminar: fin });
    const url = new URL(await f.iniciar());
    assert.equal(f.autorizando(), true);
    const cb = `http://127.0.0.1:${puerto}/oauth2callback`;
    assert.equal((await fetch(`${cb}?code=malo&state=otro`)).status, 400);
    assert.deepEqual(codigos, []);
    assert.equal((await fetch(`${cb}?code=bueno&state=${url.searchParams.get("state")}`)).status, 200);
    assert.equal(await termino, null);
    assert.deepEqual(codigos, ["bueno"]);
    await f.cerrar();
    assert.equal(f.autorizando(), false);
  });

  it("si nadie contesta, se cierra y lo dice", async () => {
    let fin!: (e: string | null) => void;
    const termino = new Promise<string | null>((r) => (fin = r));
    const f = crearConsentimiento({ clientId: "c", puerto: await puertoLibre(), canjear: async () => {}, alTerminar: fin, esperaMs: 30 });
    const vivo = setTimeout(() => {}, 2000);
    await f.iniciar();
    assert.match((await termino) ?? "", /5 minutos/);
    clearTimeout(vivo);
    assert.equal(f.autorizando(), false);
  });
});

describe("registro de conectores", () => {
  const base = { nombre: "X", categoria: "trabajo", resumen: "", puede: [], conectar: null } as const;
  const uno = (probar: Conector["probar"], falta: Conector["falta"] = () => null): Conector => ({ ...base, puede: [], id: "x", falta, probar });

  it("prueba con freno, y vuelve a probar cuando se cumple", async () => {
    let t = 0;
    let n = 0;
    const r = crearRegistro([uno(async () => `${++n}`)], { now: () => t });
    await r.ver();
    assert.equal((await r.ver())[0].detalle, "1");
    t = FRENO_MS;
    // La lista no espera: contesta con lo último y prueba por detrás.
    assert.equal((await r.ver())[0].detalle, "1");
    assert.equal((await r.ver())[0].detalle, "2");
  });

  it("rechazado queda quieto hasta olvidarlo; caído se reintenta solo", async () => {
    let t = 0;
    let n = 0;
    let err: Error = new PermisoRechazado("no");
    const r = crearRegistro([uno(async () => (n++, Promise.reject(err)))], { now: () => t });
    assert.equal((await r.ver())[0].estado, "atencion");
    t = FRENO_MS * 100;
    await r.ver();
    assert.equal(n, 1);
    err = new Error("red");
    r.olvidar("x");
    assert.equal((await r.ver())[0].estado, "caido");
    t += FRENO_MS;
    await r.ver();
    assert.equal(n, 3);
  });

  it("uno que no contesta no cuelga la lista", async () => {
    const vivo = setTimeout(() => {}, 2000);
    const r = crearRegistro([uno(() => new Promise(() => {}))], { limiteMs: 20 });
    assert.equal((await r.ver())[0].estado, "caido");
    clearTimeout(vivo);
  });

  it("sin llave no se prueba, y el que no aplica no aparece", async () => {
    const nunca = async () => assert.fail("no debía probarse");
    const r = crearRegistro([uno(nunca, () => "Falta X."), { ...uno(nunca, () => "oculto"), id: "y" }]);
    const v = await r.ver();
    assert.deepEqual(v.map((c) => [c.id, c.estado, c.detalle]), [["x", "sin-configurar", "Falta X."]]);
    assert.equal(r.olvidar("z"), false);
  });
});
