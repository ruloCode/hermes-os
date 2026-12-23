// La carpeta de trabajo del dueño no se toca: con cambios sin commitear, traer
// lo nuevo del remoto y escribir en una rama la dejan exactamente igual.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const T = mkdtempSync(join(tmpdir(), "hermes-repos-"));
process.env.HERMES_FRENTES_DIR = join(T, "estado");
const { normalizeFrentes } = await import("@hermes/shared");
const { copyOf, syncFrente } = await import("./repos.js");
const { enRama, guardar } = await import("./escribir.js");

const g = (cwd: string, ...a: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-C", cwd, ...a], { encoding: "utf8" });

test("sincronizar y escribir una spec no cambian la carpeta del dueño", async () => {
  const remoto = join(T, "remoto.git");
  const otro = join(T, "otro");
  const suyo = join(T, "suyo");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", remoto]);
  execFileSync("git", ["clone", "-q", remoto, otro], { stdio: "ignore" });
  writeFileSync(join(otro, "a.txt"), "uno\n");
  g(otro, "checkout", "-q", "-B", "main");
  g(otro, "add", ".");
  g(otro, "commit", "-qm", "uno");
  g(otro, "push", "-q", "origin", "main");
  execFileSync("git", ["clone", "-q", remoto, suyo]);

  // Trabajo a medias del dueño: rama propia, algo en el índice, algo suelto y algo nuevo.
  g(suyo, "checkout", "-qb", "mi-rama");
  writeFileSync(join(suyo, "a.txt"), "a medias\n");
  writeFileSync(join(suyo, "b.txt"), "en el índice\n");
  g(suyo, "add", "b.txt");
  writeFileSync(join(suyo, "c.txt"), "sin agregar\n");
  writeFileSync(join(otro, "a.txt"), "dos\n");
  g(otro, "commit", "-qam", "dos");
  g(otro, "push", "-q", "origin", "main");

  const foto = () => [g(suyo, "status", "--porcelain=v2", "--branch"), g(suyo, "diff"), g(suyo, "diff", "--cached"), g(suyo, "stash", "list"), readFileSync(join(suyo, "c.txt"), "utf8")];
  const antes = foto();
  const [f] = normalizeFrentes([{ id: "x", nombre: "X", proyectos: ["x"], repos: [{ ruta: suyo }] }]);
  const [estado] = await syncFrente(f);
  assert.equal(estado.error, undefined);
  assert.equal(readFileSync(join(copyOf("x", suyo), "a.txt"), "utf8"), "dos\n", "la copia tiene lo último del remoto");
  assert.deepEqual(foto(), antes);

  await enRama("x", suyo, "specs/prueba", "main", async (dir) => {
    mkdirSync(join(dir, "openspec", "changes", "prueba"), { recursive: true });
    writeFileSync(join(dir, "openspec", "changes", "prueba", "proposal.md"), "# Prueba\n");
    await guardar(dir, "prueba", "docs(openspec): prueba");
  });
  assert.match(g(suyo, "log", "-1", "--format=%s", "specs/prueba"), /prueba/);
  assert.equal(g(suyo, "ls-remote", "--heads", "origin").includes("specs/"), false, "la rama no se sube");
  assert.deepEqual(foto(), antes);
});
