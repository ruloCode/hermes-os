/** Conectores: los servicios de afuera que usa Hermes y si funcionan de verdad. */

/**
 * bien = la última prueba funcionó · atencion = rechazó el permiso y no se
 * reintenta hasta que el dueño haga algo · caido = no respondió, se vuelve a
 * probar solo · sin-configurar = falta conectarlo o falta una llave.
 */
export type EstadoConector = "bien" | "atencion" | "caido" | "sin-configurar";

export const CATEGORIAS_CONECTOR = [
  { id: "hermes", nombre: "De Hermes" },
  { id: "servidores", nombre: "Servidores" },
  { id: "trabajo", nombre: "Trabajo" },
  { id: "desarrollo", nombre: "Desarrollo" },
  { id: "negocio", nombre: "Negocio" },
  { id: "casa", nombre: "Casa" },
] as const;
export type CategoriaConector = (typeof CATEGORIAS_CONECTOR)[number]["id"];

export interface ConectorView {
  id: string;
  nombre: string;
  resumen: string;
  categoria: CategoriaConector;
  estado: EstadoConector;
  /** En palabras: la cuenta, el motivo del fallo o qué falta. */
  detalle: string | null;
  /** ISO de la última prueba. */
  comprobado: string | null;
  puede: { texto: string; escribe: boolean }[];
  /** Cómo se conecta: «google» y «app» autorizan en el navegador; null = llave en el .env o configuración. */
  conectar: "google" | "app" | null;
  /** Autorización en curso en el navegador. */
  autorizando: boolean;
  /** Por qué no terminó la última autorización. */
  error: string | null;
  /** Ids de los agentes que lo usan; null = todos. */
  agentes: string[] | null;
  /** El dueño puede elegir quién lo usa desde la interfaz. */
  eligeAgentes: boolean;
}

export interface HerramientaConector {
  nombre: string;
  descripcion: string;
  /** Hace cambios (o el servicio no dice que solo lee). */
  escribe: boolean;
}

/** Datos propios de un conector, leídos en su última prueba. */
export interface BloqueConector {
  titulo: string;
  nota?: string;
  filas: { nombre: string; valor: string; tono?: "bien" | "aviso" | "mal"; mas?: string }[];
}

export interface ConectorDetalle {
  conector: ConectorView;
  herramientas: HerramientaConector[];
  bloques: BloqueConector[];
}

/** Un cambio que un agente quiere hacer en una app y espera el sí del dueño. */
export interface PermisoPendiente {
  id: string;
  frente: string;
  app: string;
  herramienta: string;
  descripcion: string;
  /** Lo que se va a enviar, legible. */
  datos: string;
  vence: string;
}
