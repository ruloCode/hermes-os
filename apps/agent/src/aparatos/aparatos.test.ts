import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { rutaEnNube } from "../nube/modo.js";
import { Aparatos, CODIGO_MS } from "./aparatos.js";
import { aparatoPuede, esCanje } from "./routes.js";

const nuevo = () => { const f = join(mkdtempSync(join(tmpdir(), "aparatos-")), "a.json"); return { f, a: new Aparatos(f) }; };
const token = (r: object) => (r as { token: string }).token;

test("un código sirve una vez, y el permiso queda solo como huella", async () => {
  const { f, a } = nuevo();
  const { codigo } = a.nuevoCodigo();
  const t = token(await a.canjear(` ${codigo.slice(0, 4).toLowerCase()}-${codigo.slice(4)}`, "Mi teléfono"));
  assert.match(t, /^hap_.{40,}/);
  assert.ok("error" in (await a.canjear(codigo, "otro")));
  assert.equal(await a.vale(t), true);
  assert.equal(await a.vale("hap_x"), false);
  assert.equal(await a.vale(""), false);
  assert.ok(!readFileSync(f, "utf8").includes(t));
  assert.equal(statSync(f).mode & 0o777, 0o600);
  assert.ok(!JSON.stringify(await a.todos()).includes("huella"));
  // Otro arranque lo sigue reconociendo.
  assert.equal(await new Aparatos(f).vale(t), true);
});

test("vence, se quema a los cinco intentos y pedir otro anula el anterior", async () => {
  const { a } = nuevo();
  const v = a.nuevoCodigo(0);
  assert.ok("error" in (await a.canjear(v.codigo, "x", CODIGO_MS)));
  const q = a.nuevoCodigo();
  for (let i = 0; i < 5; i++) assert.ok("error" in (await a.canjear("MALO", "x")));
  assert.ok("error" in (await a.canjear(q.codigo, "x")));
  const uno = a.nuevoCodigo();
  const dos = a.nuevoCodigo();
  assert.ok("error" in (await a.canjear(uno.codigo, "x")));
  assert.ok(token(await a.canjear(dos.codigo, "x")));
});

test("quitar un aparato lo deja afuera", async () => {
  const { a } = nuevo();
  const t = token(await a.canjear(a.nuevoCodigo().codigo, ""));
  const [x] = await a.todos();
  assert.equal(x.nombre, "Teléfono");
  assert.equal(await a.quitar(x.id), true);
  assert.equal(await a.quitar(x.id), false);
  assert.equal(await a.vale(t), false);
});

test("sin permiso solo se canjea; un aparato no reparte permisos; la nube tiene las rutas", () => {
  assert.equal(esCanje("POST", "/aparatos/canje"), true);
  for (const [m, p] of [["GET", "/aparatos/canje"], ["POST", "/aparatos/codigo"], ["POST", "/aparatos/canje/x"], ["GET", "/aparatos"]]) assert.equal(esCanje(m, p), false);
  assert.equal(aparatoPuede("/aparatos/codigo"), false);
  assert.equal(aparatoPuede("/aparatos"), false);
  assert.equal(aparatoPuede("/frentes"), true);
  for (const [m, p] of [["GET", "/aparatos"], ["POST", "/aparatos/codigo"], ["POST", "/aparatos/canje"], ["DELETE", "/aparatos/abc-1"]]) assert.equal(rutaEnNube(m, p), true);
});

test("la prueba solo la reconoce el teléfono vinculado y vale para una dirección y un reto", async () => {
  const { a } = nuevo();
  const t = token(await a.canjear(a.nuevoCodigo().codigo, "x"));
  const reto = "0123456789abcdef0123456789abcdef";
  const url = "http://192.168.0.10:8650";
  const mia = (r: string, u: string, tk = t) =>
    createHmac("sha256", createHash("sha256").update(tk).digest("hex")).update(`hermes-aqui|${r}|${u}`).digest("hex");
  const [p] = await a.pruebas(reto, url);
  assert.equal(p, mia(reto, url));
  assert.notEqual(p, mia(reto, "http://192.168.0.66:8650"));
  assert.notEqual(p, mia("f".repeat(32), url));
  assert.notEqual(p, mia(reto, url, "hap_otro"));
  assert.deepEqual(await a.pruebas("corto", url), []);
});

// Mismo caso en el teléfono: core/PruebaTest.kt. Si cambia el formato, fallan los dos.
test("la firma es la que espera el teléfono", async () => {
  const f = join(mkdtempSync(join(tmpdir(), "aparatos-")), "a.json");
  writeFileSync(f, JSON.stringify([{ id: "1", nombre: "x", creadoAt: 0, vistoAt: 0, huella: createHash("sha256").update("hap_prueba").digest("hex") }]));
  assert.deepEqual(await new Aparatos(f).pruebas("0123456789abcdef0123456789abcdef", "http://192.168.0.10:8650"), ["c80ebb5d5b3da043810e43e35ce4fd0cec5d70f30eff4f80fa52748944b309ec"]);
});
