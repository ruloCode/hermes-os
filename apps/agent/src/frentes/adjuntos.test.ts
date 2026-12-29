import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { chatModel, chatModelChoices, modelIdFor } from "../agent/models.js";
import { AdjuntoInvalido, abrirAdjunto, adjuntosDelTurno, adjuntosDir, clasificar, guardarAdjunto, medidas, nombreSeguro, quitarAdjunto, rutaAdjunto, traerArchivo, tramo } from "./adjuntos.js";
import { scopeDenial } from "./scope.js";
import { abrirTurno, mostrarArchivo } from "../conectores/imagenes.js";

const home = mkdtempSync(join(tmpdir(), "hermes-adj-"));
after(() => rmSync(home, { recursive: true }));
const txt = (s: string) => new TextEncoder().encode(s);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

describe("adjuntos", () => {
  it("trae un video sin leerlo entero y rechaza lo que no se puede mostrar", async () => {
    const video = join(home, "clip.mp4");
    writeFileSync(video, Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(100)]));
    const v = await traerArchivo("f1", video, home);
    assert.deepEqual([v.tipo, v.mime, v.bytes], ["video", "video/mp4", 112]);
    assert.ok(existsSync((await rutaAdjunto("f1", v.id, home))!.ruta));
    assert.equal(await rutaAdjunto("f2", v.id, home), null);
    writeFileSync(join(home, "clave.txt"), "secreto");
    await assert.rejects(traerArchivo("f1", join(home, "clave.txt"), home), /Solo se pueden mostrar/);
    await assert.rejects(traerArchivo("f1", join(home, "nada.png"), home), /no existe/);
    // Un agente no muestra lo que no puede leer.
    const t = abrirTurno("f1", () => undefined);
    assert.equal((await mostrarArchivo("f1", video, [join(home, "otra")], home)).error, true);
    assert.equal((await mostrarArchivo("f1", video, [home], home)).error, false);
    assert.equal(t.cerrar().length, 1);
  });

  it("sirve el tramo que pide el reproductor", () => {
    assert.deepEqual(tramo("bytes=0-", 100), { desde: 0, hasta: 99 });
    assert.deepEqual(tramo("bytes=10-19", 100), { desde: 10, hasta: 19 });
    assert.deepEqual(tramo("bytes=90-500", 100), { desde: 90, hasta: 99 });
    assert.deepEqual(tramo("bytes=-10", 100), { desde: 90, hasta: 99 });
    for (const malo of ["bytes=100-", "bytes=5-2", "bytes=-", "x"]) assert.equal(tramo(malo, 100), null);
  });

  it("lee el tamaño de PNG y JPG", () => {
    assert.deepEqual(medidas(PNG), { ancho: 1, alto: 1 });
    assert.deepEqual(medidas(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0x01, 0x00, 0x02, 0x00, 1, 0, 0)), { ancho: 512, alto: 256 });
    assert.equal(medidas(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0)), null);
  });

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
