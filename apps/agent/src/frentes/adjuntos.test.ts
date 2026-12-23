import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { chatModel, chatModelChoices, modelIdFor } from "../agent/models.js";
import { AdjuntoInvalido, abrirAdjunto, adjuntosDelTurno, adjuntosDir, clasificar, guardarAdjunto, nombreSeguro, quitarAdjunto } from "./adjuntos.js";
import { scopeDenial } from "./scope.js";

const home = mkdtempSync(join(tmpdir(), "hermes-adj-"));
after(() => rmSync(home, { recursive: true }));
const txt = (s: string) => new TextEncoder().encode(s);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

describe("adjuntos", () => {
  it("mira el contenido, no la extensión", () => {
    assert.deepEqual(clasificar("foto.txt", PNG), { tipo: "imagen", mime: "image/png" });
    assert.deepEqual(clasificar("falsa.png", txt("hola")), { tipo: "documento", mime: "text/plain" });
    assert.deepEqual(clasificar("logo.svg", txt("<svg/>")), { tipo: "documento", mime: "text/plain" });
    assert.throws(() => clasificar("x.bin", Uint8Array.of(1, 0, 2)), AdjuntoInvalido);
    assert.throws(() => clasificar("vacio.txt", new Uint8Array()), /vacío/);
    assert.throws(() => clasificar("horas.xlsx", txt("PK")), /CSV/);
    assert.throws(() => clasificar("junta.m4a", txt("x")), /Agregar una junta/);
  });

  it("el nombre no sale de su carpeta ni mete líneas en el prompt", () => {
    assert.equal(nombreSeguro("../../etc/passwd"), "passwd");
    assert.equal(nombreSeguro("a\nb.md"), "ab.md");
    assert.equal(nombreSeguro("..."), "archivo");
    assert.ok(nombreSeguro(`${"x".repeat(500)}.pdf`).endsWith(".pdf"));
  });

  it("se guarda, se envía y solo entonces deja de poder quitarse", async () => {
    const a = await guardarAdjunto("f1", { name: "punto.png", bytes: PNG }, home);
    assert.deepEqual((await abrirAdjunto("f1", a.id, home))?.bytes, PNG);
    const t = await adjuntosDelTurno("f1", [a.id], home);
    assert.deepEqual(t?.adjuntos, [a]);
    assert.match(t?.nota ?? "", /punto\.png/);
    assert.equal(await quitarAdjunto("f1", a.id, home), false);
    const b = await guardarAdjunto("f1", { name: "n.md", bytes: txt("# hola") }, home);
    assert.equal(await quitarAdjunto("f1", b.id, home), true);
    assert.equal(existsSync(join(adjuntosDir("f1", home), b.id)), false);
  });

  it("un agente no alcanza los de otro", async () => {
    const a = await guardarAdjunto("f1", { name: "n.md", bytes: txt("privado") }, home);
    assert.equal(await abrirAdjunto("f2", a.id, home), null);
    await assert.rejects(adjuntosDelTurno("f2", [a.id], home), AdjuntoInvalido);
    assert.equal(await abrirAdjunto("f1", "../f1", home), null);
    const scope = { nombre: "F2", roots: [adjuntosDir("f2", home)], writable: [], projects: [] };
    assert.ok(scopeDenial(scope, home, "Read", { file_path: join(adjuntosDir("f1", home), a.id, "archivo", "n.md") }));
    assert.equal(scopeDenial(scope, home, "Read", { file_path: join(adjuntosDir("f2", home), "x") }), null);
  });
});

describe("modelo elegido para la conversación", () => {
  it("solo vale uno de la lista; lo demás es el automático", () => {
    const opciones = chatModelChoices();
    for (const o of opciones) assert.equal(chatModel(o.id), o.id);
    assert.equal(chatModel("otro-modelo"), undefined);
    assert.equal(chatModel(undefined), undefined);
    assert.ok(modelIdFor("chat"));
  });
});
