/**
 * La Mac centro se anuncia en el wifi (Bonjour, `_hermes-agent._tcp`) para que el
 * teléfono la encuentre cuando el router le cambia la dirección. macOS vuelve a
 * publicar solo la IP nueva mientras `dns-sd` siga vivo.
 *
 * Anunciarse no da permiso a nadie: el teléfono exige una prueba antes de mandar
 * su llave (aparatos/aparatos.ts, `pruebas`).
 */
import { spawn, type ChildProcess } from "node:child_process";

export const SERVICIO = "_hermes-agent._tcp";
const REINTENTO_MS = 60_000;

export function anunciar(nombre: string, puerto: number): void {
  let hijo: ChildProcess | null = null;
  let fin = false;
  const lanzar = () => {
    if (fin) return;
    hijo = spawn("/usr/bin/dns-sd", ["-R", nombre, SERVICIO, "local", String(puerto)], { stdio: "ignore", env: {} });
    hijo.on("error", (e) => console.error("[red] no pude anunciarme en el wifi:", e.message));
    // "close" llega también si no arrancó: un solo reintento por intento.
    hijo.on("close", () => void setTimeout(lanzar, REINTENTO_MS).unref());
  };
  lanzar();
  process.on("exit", () => {
    fin = true;
    hijo?.kill();
  });
}
