import { registerJob } from "../jobs.js";
import { alGuardarActa } from "../meetings/ingest.js";
import { cerrarHuerfanas } from "./decidir.js";
import { alTerminarJunta, retomarJuntas } from "./junta-specs.js";
import { syncAllFrentes } from "./repos.js";

export function registerFrentesJobs(): void {
  registerJob("repos-de-frentes", 30 * 60_000, syncAllFrentes);
  alGuardarActa.push(alTerminarJunta);
  // Un agente de ensayo no retoma ni cierra lo que está haciendo producción.
  if (process.env.HERMES_JOBS === "off") return;
  void cerrarHuerfanas()
    .then(retomarJuntas)
    .catch((err) => console.error("[frentes] al arrancar:", String(err).slice(0, 200)));
}
