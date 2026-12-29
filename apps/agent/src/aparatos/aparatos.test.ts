import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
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
