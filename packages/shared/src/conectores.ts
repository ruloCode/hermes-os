/** Conectores: los servicios de afuera que usa Hermes y si funcionan de verdad. */

/**
 * bien = la última prueba funcionó · atencion = rechazó el permiso y no se
 * reintenta hasta que el dueño haga algo · caido = no respondió, se vuelve a
 * probar solo · sin-configurar = falta una llave.
 */
export type EstadoConector = "bien" | "atencion" | "caido" | "sin-configurar";

export interface ConectorView {
  id: string;
  nombre: string;
  resumen: string;
  estado: EstadoConector;
  /** En palabras: la cuenta, el motivo del fallo o qué falta. */
  detalle: string | null;
  /** ISO de la última prueba. */
  comprobado: string | null;
  puede: { texto: string; escribe: boolean }[];
  /** Se conecta autorizando en el navegador; null = llave en el .env. */
  conectar: "google" | null;
  /** Autorización en curso en el navegador. */
  autorizando: boolean;
}
