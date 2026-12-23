import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FRENTE_GENERAL,
  applyVocabulary,
  changeTitle,
  frenteOfProject,
  isFaithfulCleanup,
  isOwner,
  normalizeFrentes,
  ownerNamesIn,
  tasksProgress,
} from "@hermes/shared";

const frentes = normalizeFrentes([
  { id: "acme", nombre: "Acme", proyectos: ["acme-web", "acme-bot"], alias: ["Beto"], noSoyYo: ["Leo"], repos: [{ ruta: "/r/web", base: "develop" }, { ruta: "/r/x", base: "--upload-pack=x" }] },
  { id: "acme", nombre: "Repetido" },
  { id: "propios", proyectos: ["acme-bot", "blog"], alTerminarJunta: true },
]);

describe("frentes", () => {
  it("deja cada proyecto en un solo frente y agrega el general", () => {
    assert.deepEqual(frentes.map((f) => f.id), ["acme", "propios", FRENTE_GENERAL]);
    assert.deepEqual(frentes[1].proyectos, ["blog"]);
  });
  it("descarta una base que git leería como opción", () => {
    assert.deepEqual(frentes[0].repos, [{ ruta: "/r/web", base: "develop" }]);
  });
  it("sin configuración queda solo el general", () => {
    assert.deepEqual(normalizeFrentes(null).map((f) => f.id), [FRENTE_GENERAL]);
  });
  it("un proyecto sin frente llega al general", () => {
    assert.equal(frenteOfProject(frentes, "ACME-WEB").id, "acme");
    assert.equal(frenteOfProject(frentes, "otro").id, FRENTE_GENERAL);
    assert.equal(frenteOfProject(frentes, null).id, FRENTE_GENERAL);
  });
  it("reconoce al dueño por frente y respeta quién es otra persona", () => {
    const acme = ownerNamesIn(frentes[0], "Ana", ["Leo", "Nita"]);
    assert.deepEqual(acme, ["Ana", "Beto", "Nita"]);
    assert.equal(isOwner("Beto Ruiz", { name: acme[0], aliases: acme.slice(1) }), true);
    assert.equal(isOwner("Leo", { name: acme[0], aliases: acme.slice(1) }), false);
    assert.equal(isOwner("Leo", { name: "Ana", aliases: ownerNamesIn(frentes[1], "Ana", ["Leo"]) }), true);
    assert.equal(isOwner("Anabel", { name: acme[0], aliases: acme.slice(1) }), false);
    assert.equal(isOwner("Yo", { name: acme[0], aliases: acme.slice(1) }), true);
  });
});

describe("cambios de OpenSpec", () => {
  it("cuenta las casillas de tasks.md", () => {
    assert.deepEqual(tasksProgress("# T\n- [x] 1\n- [ ] 2\n  - [X] 2.1\ntexto [x]"), { hechas: 2, total: 3 });
  });
  it("usa el título del documento o la carpeta", () => {
    assert.equal(changeTitle("# Permisos por usuario\n", "x"), "Permisos por usuario");
    assert.equal(changeTitle("## Why\n", "links-de-envio"), "Links de envio");
  });
});

describe("vocabulario del dictado", () => {
  const vocab = [{ term: "Norvia" }, { term: "Marcela", persona: true }, { term: "María", persona: true }, { term: "Agentes Front" }];
  it("corrige lo que suena casi igual y lo reporta", () => {
    const r = applyVocabulary("dile a Marsela que en Norbia falta", vocab);
    assert.equal(r.text, "dile a Marcela que en Norvia falta");
    assert.deepEqual(new Set(r.corrections.map((c) => c.a)), new Set(["Marcela", "Norvia"]));
  });
  it("no cambia un nombre por otro parecido", () => {
    assert.equal(applyVocabulary("habló Mario", vocab).text, "habló Mario");
  });
  it("lo que ya está bien no es corrección", () => {
    assert.deepEqual(applyVocabulary("en teklar", vocab).corrections, []);
  });
  it("términos de dos palabras", () => {
    assert.equal(applyVocabulary("revisa el agentes fron hoy", vocab).text, "revisa el Agentes Front hoy");
  });
  it("una corrección devuelta no se repite", () => {
    assert.equal(applyVocabulary("en Norbia", vocab, [{ de: "Norbia", a: "Norvia" }]).text, "en Norbia");
  });
});

describe("limpieza del dictado", () => {
  const raw = "eh bueno quiero que revises el reporte de ayer o sea el reporte y me digas cuántos registros fallaron";
  it("acepta quitar muletillas", () => {
    assert.equal(isFaithfulCleanup(raw, "Quiero que revises el reporte de ayer y me digas cuántos registros fallaron."), true);
  });
  it("rechaza pedidos agregados y resúmenes", () => {
    assert.equal(isFaithfulCleanup(raw, "Quiero que revises el reporte de ayer, me digas cuántos registros fallaron y envíes correo a Pedro con copia."), false);
    assert.equal(isFaithfulCleanup(raw, "Revises reporte."), false);
  });
});
