/**
 * Autorizar Google desde la terminal (lo mismo que «Reconectar» en Ajustes,
 * Conectores):  pnpm --filter @hermes/agent google:auth
 *
 * Guarda el permiso en ~/.hermes-os/secrets/google.json (600) y nunca lo
 * imprime. Hay que reiniciar el agente para que lo lea; desde Ajustes no.
 *
 * Requisitos previos (Google Cloud Console):
 *  1. Proyecto + habilitar "Google Calendar API", "YouTube Data API v3",
 *     "YouTube Analytics API" y "Gmail API".
 *  2. Pantalla de consentimiento OAuth (External) con publishing status
 *     "In production" — NO "Testing": en Testing los permisos CADUCAN A LOS 7
 *     DÍAS. Publicarla quita ese vencimiento aunque siga sin verificar.
 *     https://developers.google.com/identity/protocols/oauth2
 *  3. Credencial "ID de cliente de OAuth" tipo "Aplicación web" con el redirect
 *     URI  http://localhost:8788/oauth2callback
 *  4. En el .env: GOOGLE_OAUTH_CLIENT_ID y GOOGLE_OAUTH_CLIENT_SECRET.
 */
import { spawn } from "node:child_process";
import { crearConsentimiento } from "../src/conectores/google-consentimiento.js";
import { env } from "../src/env.js";
import { googleAuth } from "../src/google-auth.js";

if (!googleAuth.conCliente()) {
  console.error("Faltan GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET en el .env.");
  process.exit(1);
}
const flujo = crearConsentimiento({
  clientId: env.GOOGLE_OAUTH_CLIENT_ID,
  puerto: env.GOOGLE_OAUTH_PORT,
  canjear: googleAuth.canjear,
  alTerminar: (error) => {
    console.log(error ? `✖ ${error}` : "✅ Google quedó conectado. Reinicia el agente: launchctl kickstart -k gui/$UID/com.hermes-os.agent");
    setTimeout(() => process.exit(error ? 1 : 0), 500);
  },
});
const url = await flujo.iniciar();
console.log(`Abriendo el navegador para autorizar Google. Si no abre, entra a:\n\n${url}\n`);
spawn("open", [url], { stdio: "ignore", detached: true }).on("error", () => {
  /* sin `open` (no-macOS): se abre la URL a mano */
});
