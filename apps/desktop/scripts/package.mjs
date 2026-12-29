// Arma «Hermes OS.app» en out/ y, con --install, la copia a /Applications.
// La app no trae dependencias: se empaqueta solo dist/ + assets/.
import { packager } from "@electron/packager";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const out = join(root, "out");
const NAME = "Hermes OS";
const ID = "com.hermes-os.desktop";
const stage = join(out, "stage");
rmSync(out, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
for (const dir of ["dist", "assets"]) cpSync(join(root, dir), join(stage, dir), { recursive: true });
writeFileSync(join(stage, "package.json"), JSON.stringify({ name: "hermes", productName: NAME, version: pkg.version, type: "module", main: pkg.main }));

const [dir] = await packager({
  dir: stage,
  out,
  name: NAME,
  platform: "darwin",
  arch: process.arch,
  electronVersion: pkg.devDependencies.electron,
  appBundleId: ID,
  appCategoryType: "public.app-category.productivity",
  icon: join(root, "assets/icon.icns"),
  prune: false,
  overwrite: true,
  extendInfo: {
    CFBundleDevelopmentRegion: "es",
    NSMicrophoneUsageDescription: "Hermes escucha tus juntas, tus dictados y las llamadas de voz.",
    NSCameraUsageDescription: "Hermes usa la cámara para los gestos y la visión en vivo.",
    NSAudioCaptureUsageDescription: "Hermes transcribe lo que dicen los demás en la llamada.",
    NSLocalNetworkUsageDescription: "Hermes se conecta a tu Mac central por la red local.",
  },
});
const built = join(dir, `${NAME}.app`);
// Firma local: sin ella macOS no la abre en Apple Silicon ni recuerda los permisos.
execFileSync("codesign", ["--force", "--deep", "--sign", "-", built], { stdio: "inherit" });
execFileSync("codesign", ["--verify", "--deep", "--strict", built], { stdio: "inherit" });
const zip = join(out, "Hermes-OS.zip");
execFileSync("ditto", ["-c", "-k", "--keepParent", built, zip]);
rmSync(stage, { recursive: true, force: true });
if (process.argv.includes("--install")) {
  const target = `/Applications/${NAME}.app`;
  if (existsSync(target)) {
    // Solo se reemplaza a sí misma: otra app con ese nombre no es nuestra.
    const id = execFileSync("plutil", ["-extract", "CFBundleIdentifier", "raw", join(target, "Contents/Info.plist")], { encoding: "utf8" }).trim();
    if (id !== ID) throw new Error(`${target} es otra app (${id}); no se toca`);
    rmSync(target, { recursive: true });
  }
  execFileSync("ditto", [built, target]);
  console.log(`Instalada en ${target}`);
}
console.log(`Para otra Mac: ${zip}`);
