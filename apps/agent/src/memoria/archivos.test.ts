import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";

const raiz = await mkdtemp(join(tmpdir(), "archivos-"));
process.env.HERMES_HOME = join(raiz, "home");
process.env.HERMES_DATA_DIR = join(raiz, "data");
const { guardarRecuerdo, leerRecuerdos, recuerdosPath } = await import("./recuerdos.js");
const { fuentes, leerCharlas, leerNotas, REFRESCO_BASE_MS } = await import("./fuentes-archivos.js");
const { versionar, ultimaVersion } = await import("./historial.js");
const { archivarNota, quitarNota } = await import("../frentes/nota-archivo.js");
const { copiar, estadoCopia } = await import("./copia.js");
after(() => rm(raiz, { recursive: true, force: true }));

const r = (id: string, content: string) => ({ id, type: "user", content, summary: null, project_slug: null, tags: [], importance: 3, source: "t", machine: "m", created_at: "2026-12-01T00:00:00Z" });

describe("recuerdos en archivo", () => {
  it("gana la última versión y una línea cortada no daña las demás", async () => {
    await guardarRecuerdo(r("a", "precio 100"));
    await writeFile(recuerdosPath(), (await readFile(recuerdosPath(), "utf8")) + '{"id":"x","conte');
    await guardarRecuerdo(r("a", "precio 120"));
    assert.deepEqual((await leerRecuerdos()).map((x) => x.content), ["precio 120"]);
  });
});

describe("nota del teléfono", () => {
  const vault = join(raiz, "vault");
  const n = { id: "nota-0001", texto: "comprar pan", creada: "2026-12-25T23:05:00Z" };

  it("queda en 00 Inbox con el texto literal y un reintento no duplica", async () => {
    await archivarNota(vault, "America/Bogota", n);
    await archivarNota(vault, "America/Bogota", { ...n, creada: "2026-12-26T01:00:00Z" });
    const archivos = await readdir(join(vault, "00 Inbox"));
    assert.deepEqual(archivos, ["2026-12-25-1805-nota-0001.md"]);
    assert.match(await readFile(join(vault, "00 Inbox", archivos[0]!), "utf8"), /comprar pan/);
    assert.equal((await leerNotas(vault))[0]!.text, "comprar pan");
  });

  it("borrada, el historial la conserva", async () => {
    const dir = join(raiz, "historial.git");
    assert.equal(await versionar(vault, dir), 1);
    assert.equal(await versionar(vault, dir), 0);
    await quitarNota(vault, n.id);
    assert.equal(await versionar(vault, dir), 1);
    assert.ok(await ultimaVersion(vault, dir));
    assert.deepEqual(await readdir(join(vault, "00 Inbox")), []);
  });

  it("sin vault la lectura falla, para que el índice conserve lo que tenía", async () => {
    await assert.rejects(leerNotas(join(raiz, "no-existe")));
  });
});

describe("fuentes", () => {
  it("junta archivos activos, archivados y la exportación sin repetir", async () => {
    const msg = { role: "user", content: "una pregunta bastante larga", ts: "2026-12-01T10:00:00Z" };
    await mkdir(join(raiz, "data", "conversations", "archive", "casa"), { recursive: true });
    await writeFile(join(raiz, "data", "conversations", "casa.json"), JSON.stringify([msg]));
    await writeFile(join(raiz, "data", "conversations", "archive", "casa", "1.json"), JSON.stringify([msg, { ...msg, content: "otra respuesta también larga" }]));
    const docs = await leerCharlas(join(raiz, "data"), join(raiz, "home", "backups"));
    assert.equal(docs.length, 2);
    assert.ok(docs.every((d) => d.project === "casa"));
  });

  it("memorias, notas y charlas salen de archivos; la base se relee poco", async () => {
    let lecturas = 0;
    const consulta: any = { select: () => consulta, order: () => consulta, eq: () => consulta, neq: () => consulta, in: () => consulta, not: () => consulta, gte: () => consulta, is: () => consulta, limit: () => consulta, range: () => consulta, then: (ok: any) => ok({ data: [], error: null }) };
    const db: any = { from: () => (lecturas++, consulta) };
    let t = 0;
    const d = { home: join(raiz, "home"), vault: join(raiz, "vault"), dataDir: join(raiz, "data") };
    const origen = fuentes(db, d, () => t).map((c) => `${c.origin}:${c.id}`);
    for (const id of ["memory", "vault", "conversation"]) assert.ok(origen.includes(`local:${id}`) && !origen.includes(`supabase:${id}`));
    const leer = () => Promise.all(fuentes(db, d, () => t).filter((c) => c.origin === "supabase").map((c) => c.collect()));
    await leer();
    const una = lecturas;
    await leer();
    assert.equal(lecturas, una);
    t += REFRESCO_BASE_MS;
    await leer();
    assert.equal(lecturas, una * 2);
  });
});

describe("copia diaria", () => {
  it("cuenta solo si trae las notas, va al segundo disco cuando aparece y no lleva secretos", async () => {
    const home = join(raiz, "copia", ".hermes");
    const vault = join(raiz, "copia", "vault");
    const dataDir = join(raiz, "copia", ".data");
    for (const d of [join(home, "secrets"), vault, dataDir]) await mkdir(d, { recursive: true });
    await writeFile(join(home, "secrets", "llave"), "no");
    await writeFile(join(vault, "a.md"), "nota");
    const o = { home, vault, dataDir, destino: join(raiz, "copia", "local"), disco: join(raiz, "copia", "disco", "copias"), ahora: Date.parse("2026-12-25T10:00:00Z") };
    await copiar(o);
    assert.equal((await estadoCopia(home)).enDisco, null);
    await mkdir(join(raiz, "copia", "disco"));
    await copiar({ ...o, ahora: o.ahora + 60_000 });
    assert.deepEqual(await readdir(o.disco), ["2026-12-25-1000.tgz"]);
    const { execFileSync } = await import("node:child_process");
    const dentro = execFileSync("tar", ["tzf", join(o.disco, "2026-12-25-1000.tgz")]).toString();
    assert.match(dentro, /vault\/a\.md/);
    assert.doesNotMatch(dentro, /secrets/);
  });
});
