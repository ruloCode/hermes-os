// Por dónde se llega al Hermes central. Lógica pura: qué direcciones se
// aceptan, en qué orden se prueban y qué se aprende de `/health`.

export const WEB_PORT = 31415;
export const AGENT_PORT = 8650;

export interface CenterConfig {
  /** Nombre que el centro da en /health; evita hablarle a otro Hermes de la red. */
  machine?: string;
  /** Bases del agente ya conocidas, la preferida primero. */
  routes: string[];
}

const PRIVATE_HOST =
  /^(?:localhost|127\.0\.0\.1|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])(?:\.\d{1,3}){2}|[a-z0-9-]+\.local|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net)$/i;

/**
 * Lo que alguien escribe («192.168.1.20», «mi-mini.local», la URL del tablero)
 * → la base del agente. Solo red privada o Tailscale: la app le entrega el
 * micrófono y la llave a esa dirección. null = no se acepta.
 */
export function agentBase(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `http://${raw}`);
  } catch {
    return null;
  }
  if (!PRIVATE_HOST.test(url.hostname)) return null;
  // El puerto del tablero también vale: es la dirección que la gente tiene a mano.
  const port = url.port && url.port !== String(WEB_PORT) ? url.port : String(AGENT_PORT);
  return `${url.protocol}//${url.hostname}${url.protocol === "https:" && !url.port ? "" : `:${port}`}`;
}

/** El tablero vive en la misma máquina que el agente. */
export function webBase(agent: string): string {
  return `http://${new URL(agent).hostname}:${WEB_PORT}`;
}

export interface Health {
  ok?: boolean;
  machine?: string;
  hub?: boolean;
  routes?: { lan?: string | null; tailnet?: string | null };
}

/** ¿Quien contestó es el centro? Una réplica (hub apagado) no lo es. */
export function isCenter(health: Health | null, machine?: string): boolean {
  return !!health?.ok && health.hub === true && (!machine || health.machine === machine);
}

/** Orden de prueba: esta misma máquina, luego lo conocido. */
export function candidates(config: CenterConfig): string[] {
  return [...new Set([`http://localhost:${AGENT_PORT}`, ...config.routes])];
}

/** Lo que el centro publica se guarda: red local primero, Tailscale después, lo escrito a mano al final. */
export function learn(config: CenterConfig, health: Health, via: string): CenterConfig {
  const published = [health.routes?.lan, health.routes?.tailnet]
    .map((r) => (r ? agentBase(r) : null))
    .filter((r): r is string => !!r);
  // Un nombre (.local) sobrevive a que el router cambie la IP: no se descarta.
  const named = config.routes.filter((r) => /\.(local|ts\.net)$/i.test(new URL(r).hostname));
  const local = /^(localhost|127\.0\.0\.1)$/.test(new URL(via).hostname);
  return {
    machine: health.machine ?? config.machine,
    routes: [...new Set([...published, ...named, ...(local ? [] : [via])])].slice(0, 6),
  };
}
