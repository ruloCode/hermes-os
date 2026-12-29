/**
 * Llaves de servicios que no autorizan en el navegador: del .env o de
 * ~/.hermes-os/secrets/<id>_api_key (600). Se leen en cada uso: cambiar el
 * archivo no pide reiniciar. Nunca pasan al CLI ni al modelo.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { HERMES_HOME } from "../home.js";

const VARIABLE = { fal: "FAL_KEY", postiz: "POSTIZ_API_KEY" } as const;
export type ServicioConLlave = keyof typeof VARIABLE;

export function llaveDe(id: ServicioConLlave): string | null {
  const delEnv = process.env[VARIABLE[id]]?.trim();
  if (delEnv) return delEnv;
  try {
    return readFileSync(join(HERMES_HOME, "secrets", `${id}_api_key`), "utf8").trim() || null;
  } catch {
    return null;
  }
}

export const faltaLlave = (id: ServicioConLlave): string | null =>
  llaveDe(id) ? null : `Falta la llave: ${VARIABLE[id]} en el .env o el archivo ~/.hermes-os/secrets/${id}_api_key.`;
