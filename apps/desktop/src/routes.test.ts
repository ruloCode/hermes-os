import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { agentBase, candidates, isCenter, learn, webBase } from "./routes.ts";

describe("dirección del centro", () => {
  it("acepta IP, nombre local, Tailscale y la URL del tablero", () => {
    assert.equal(agentBase("192.168.1.20"), "http://192.168.1.20:8650");
    assert.equal(agentBase(" mi-mini.local "), "http://mi-mini.local:8650");
    assert.equal(agentBase("http://192.168.1.20:31415/"), "http://192.168.1.20:8650");
    assert.equal(agentBase("100.101.2.3:9000"), "http://100.101.2.3:9000");
    assert.equal(agentBase("https://mini.red.ts.net"), "https://mini.red.ts.net");
  });
  it("rechaza lo que no es red privada", () => {
    for (const bad of ["", "ejemplo.com", "8.8.8.8", "192.168.1.20.ejemplo.com", "100.200.1.1", "http://"])
      assert.equal(agentBase(bad), null, bad);
  });
  it("el tablero sale del mismo host", () => {
    assert.equal(webBase("http://mi-mini.local:8650"), "http://mi-mini.local:31415");
  });
});

describe("quién es el centro", () => {
  it("una réplica con el centro apagado no lo es", () => {
    assert.equal(isCenter({ ok: true, hub: false, machine: "a" }), false);
    assert.equal(isCenter(null), false);
  });
  it("otro Hermes de la red tampoco", () => {
    assert.equal(isCenter({ ok: true, hub: true, machine: "b" }, "a"), false);
    assert.equal(isCenter({ ok: true, hub: true, machine: "a" }, "a"), true);
  });
});

describe("rutas aprendidas", () => {
  it("red local, Tailscale, y el nombre escrito a mano se conserva", () => {
    const next = learn(
      { routes: ["http://mi-mini.local:8650", "http://192.168.1.9:8650"] },
      { ok: true, hub: true, machine: "a", routes: { lan: "http://192.168.1.20:8650", tailnet: "http://100.101.2.3:8650" } },
      "http://mi-mini.local:8650",
    );
    assert.deepEqual(next, {
      machine: "a",
      routes: ["http://192.168.1.20:8650", "http://100.101.2.3:8650", "http://mi-mini.local:8650"],
    });
  });
  it("primero se prueba esta máquina, sin repetir", () => {
    assert.deepEqual(candidates({ routes: ["http://localhost:8650", "http://a.local:8650"] }), [
      "http://localhost:8650",
      "http://a.local:8650",
    ]);
  });
});
