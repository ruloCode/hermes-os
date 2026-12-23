import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeFrentes, type FrenteServidor } from "@hermes/shared";
import { argsSsh, explicar, ordenInvalida, pedir } from "./servidor.js";

const s: FrenteServidor = { nombre: "Acme", host: "203.0.113.7", usuario: "agente", llave: "~/.ssh/acme", acciones: ["estado", "reiniciar <servicio>", "desplegar <servicio> <sha>"] };
const sha = "a".repeat(40);

describe("servidor de un frente", () => {
  it("solo deja pasar órdenes de la lista, sin nada de shell", () => {
    for (const ok of ["estado", "reiniciar web", `desplegar web-uno ${sha}`]) assert.equal(ordenInvalida(s, ok), null, ok);
    for (const mal of ["", "bash", "estado; id", "estado\nid", "reiniciar $(id)", "reiniciar -x", "-oProxyCommand=x", "aprobar web", "estado && id", "reiniciar ../x"]) {
      assert.notEqual(ordenInvalida(s, mal), null, mal);
    }
  });
  it("usa solo la llave del agente y un servidor conocido", () => {
    const a = argsSsh(s, "estado");
    for (const x of ["IdentitiesOnly=yes", "IdentityAgent=none", "StrictHostKeyChecking=yes", "BatchMode=yes"]) assert.ok(a.includes(x), x);
    assert.equal(a[a.indexOf("-F") + 1], "/dev/null");
    assert.deepEqual(a.slice(-3), ["--", "203.0.113.7", "estado"]);
  });
  it("una orden inválida ni siquiera se conecta", async () => {
    let n = 0;
    await pedir("acme", s, "rm todo", { correr: async () => (n++, { codigo: 0, texto: "" }) });
    assert.equal(n, 0);
  });
  it("un rechazo no invita a buscar otra vía; sin llave instalada lo dice", () => {
    assert.match(explicar({ codigo: 2, texto: "falta la aprobación" }), /RECHAZADA.*falta la aprobación[\s\S]*No busques otra vía/);
    assert.match(explicar({ codigo: 255, texto: "agente@x: Permission denied (publickey)." }), /falta instalarla/);
  });
  it("lo que tarda no bloquea la conversación, no se repite y avisa al terminar", async () => {
    let soltar!: () => void;
    const avisos: string[] = [];
    const correr = () => new Promise<{ codigo: number; texto: string }>((r) => (soltar = () => r({ codigo: 0, texto: "web: desplegado" })));
    const o = { correr, esperaMs: 5, avisar: (t: string) => avisos.push(t) };
    assert.match(await pedir("acme", s, `desplegar web ${sha}`, o), /Sigue en curso/);
    assert.match(await pedir("acme", s, `desplegar web ${sha}`, o), /sigue en curso/);
    soltar();
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(avisos.length, 1);
    assert.match(avisos[0], /Terminó[\s\S]*web: desplegado/);
  });
  it("la configuración incompleta o rara se descarta", () => {
    const con = (servidor: unknown) => normalizeFrentes([{ id: "acme", servidor }])[0].servidor;
    assert.deepEqual(con(s), s);
    assert.equal(con(undefined), undefined);
    assert.equal(con({ ...s, host: "-oProxyCommand=x" }), undefined);
    assert.equal(con({ ...s, usuario: "a b" }), undefined);
    assert.equal(con({ ...s, llave: "" }), undefined);
    assert.equal(con({ ...s, acciones: [] }), undefined);
  });
});
