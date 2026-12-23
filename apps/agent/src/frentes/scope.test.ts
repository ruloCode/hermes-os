import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { scopeDenial, type TurnScope } from "./scope.js";

const scope: TurnScope = { nombre: "Acme", roots: ["/copias/acme", "/vault/projects/acme"], writable: ["/vault/projects/acme"], projects: ["acme"] };
const cwd = "/copias/acme";
const deny = (tool: string, input: Record<string, unknown>) => scopeDenial(scope, cwd, tool, input) !== null;

describe("alcance de un frente", () => {
  it("lee sus repos y sus notas, nada más", () => {
    assert.equal(deny("Read", { file_path: "web/src/a.ts" }), false);
    assert.equal(deny("Read", { file_path: "/vault/projects/acme/reuniones/x.md" }), false);
    assert.equal(deny("Read", { file_path: "/vault/projects/otro/reuniones/x.md" }), true);
    assert.equal(deny("Read", { file_path: "../otro/a.ts" }), true);
    assert.equal(deny("Read", { file_path: "~/.ssh/id_rsa" }), true);
    assert.equal(deny("Read", { file_path: "/copias/acme-dos/a.ts" }), true);
  });
  it("busca solo adentro", () => {
    assert.equal(deny("Grep", { pattern: "/api/x" }), false);
    assert.equal(deny("Grep", { pattern: "x", path: "/vault/projects" }), true);
    assert.equal(deny("Glob", { pattern: "../**/*.md" }), true);
    assert.equal(deny("Glob", { pattern: "**/*.md" }), false);
  });
  it("no cambia código; sí la nota del proyecto", () => {
    assert.equal(deny("Write", { file_path: "/copias/acme/web/a.ts" }), true);
    assert.equal(deny("Edit", { file_path: "/vault/projects/acme/Acme.md" }), false);
  });
  it("de la terminal, solo consultar git", () => {
    assert.equal(deny("Bash", { command: "git -C web log --oneline -5" }), false);
    assert.equal(deny("Bash", { command: "git -C '/copias/acme/web' diff HEAD~3 --stat" }), false);
    for (const command of ["git push", "git -C /otro/repo log", "git log; rm x", "git log > a", "git branch -D x", "cat ../otro/a", "git -C ../otro log", "git diff --no-index /etc/passwd x", "git log --output=/tmp/x", "git -c core.pager=x log"]) {
      assert.equal(deny("Bash", { command }), true, command);
    }
  });
  it("las tools de Hermes nombran un proyecto del frente", () => {
    assert.equal(deny("mcp__hermes__search_meetings", { query: "x", project: "acme" }), false);
    assert.equal(deny("mcp__hermes__search_meetings", { query: "x" }), true);
    assert.equal(deny("mcp__hermes__search_knowledge", { query: "x", project: "otro" }), true);
    assert.equal(deny("mcp__hermes__search_vault", { query: "x" }), true);
  });
});

describe("repos al día sobre repos reales", () => {
  const g = (dir: string, ...args: string[]) =>
    execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  let root = "";
  let prevDir: string | undefined;
  let syncRepo: typeof import("./repos.js").syncRepo;
  before(async () => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "frentes-")));
    prevDir = process.env.HERMES_FRENTES_DIR;
    process.env.HERMES_FRENTES_DIR = join(root, "hermes");
    ({ syncRepo } = await import("./repos.js"));
    execFileSync("git", ["init", "-q", "-b", "main", join(root, "otro")]);
    writeFileSync(join(root, "otro", "a.txt"), "uno\n");
    g(join(root, "otro"), "add", ".");
    g(join(root, "otro"), "commit", "-qm", "uno");
    execFileSync("git", ["clone", "-q", join(root, "otro"), join(root, "mio")]);
  });
  after(() => {
    if (prevDir === undefined) delete process.env.HERMES_FRENTES_DIR;
    else process.env.HERMES_FRENTES_DIR = prevDir;
  });

  it("trae lo nuevo a la copia y deja la carpeta exactamente igual", async () => {
    const mio = join(root, "mio");
    const first = await syncRepo("acme", { ruta: mio, base: "main" });
    assert.equal(first.ok, true, first.error);
    writeFileSync(join(root, "otro", "a.txt"), "dos\n");
    g(join(root, "otro"), "commit", "-qam", "dos");
    writeFileSync(join(mio, "a.txt"), "mi cambio sin commitear\n");
    const look = () => [g(mio, "rev-parse", "HEAD"), g(mio, "branch", "--show-current"), readFileSync(join(mio, "a.txt"), "utf8"), readFileSync(join(mio, ".git", "index")).toString("hex")];
    const was = look();
    const next = await syncRepo("acme", { ruta: mio, base: "main" }, first);
    assert.deepEqual(look(), was);
    assert.equal(readFileSync(join(root, "hermes", "repos", "acme", "mio", "a.txt"), "utf8"), "dos\n");
    assert.equal(next.nuevos, 1);
    assert.deepEqual(next.carpeta, { rama: "main", atras: 1, cambios: 1 });
  });
  it("si no se puede actualizar, conserva la copia y dice por qué", async () => {
    const prev = await syncRepo("acme", { ruta: join(root, "mio"), base: "main" });
    g(join(root, "mio"), "remote", "set-url", "origin", join(root, "no-existe"));
    const r = await syncRepo("acme", { ruta: join(root, "mio"), base: "main" }, prev);
    assert.equal(r.ok, false);
    assert.ok(r.error);
    assert.equal(r.fetchedAt, prev.fetchedAt);
    assert.equal(r.ultimo?.asunto, "dos");
  });
});
