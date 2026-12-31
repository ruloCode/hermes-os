/**
 * Hermes corriendo en su propio servidor (`HERMES_NUBE=on`): qué puede y qué no.
 *
 * Son listas cerradas a propósito: una tool o una ruta nueva nace apagada en la
 * nube hasta que alguien la agregue aquí. La terminal, la Mac, las luces, la
 * plata y las juntas en vivo no existen en ese proceso.
 */
export const enNube = (): boolean => process.env.HERMES_NUBE === "on";

/** Tools de Hermes que sirven solo con las notas, los repos y las tareas aisladas. */
const TOOLS = new Set(["search_vault", "get_project_status", "update_project_note", "capture_idea", "meetings_digest", "cloud_task", "cloud_task_status"].map((t) => `mcp__hermes__${t}`));
const SIN = ["Bash", "BashOutput", "KillShell", "Task", "NotebookEdit"];

/** Lo que se le quita a un turno en la nube. En una Mac, nada. */
export const toolsApagadas = (todas: string[]): string[] => (enNube() ? [...SIN, ...todas.filter((t) => !TOOLS.has(t))] : []);

const RUTAS: [string, RegExp][] = [
  ["GET", /^\/(health|frentes|nube|usage|aparatos)(\/|$)/],
  ["POST", /^\/aparatos\/(codigo|canje)$/],
  ["DELETE", /^\/aparatos\/[\w-]+$/],
  ["POST", /^\/frentes\/[\w-]+\/(mensajes|sync|adjuntos|vocabulario|dictate|turno|cola)(\/|$)/],
  ["DELETE", /^\/frentes\/[\w-]+\/(cola|adjuntos)(\/|$)/],
  ["POST", /^\/nube\/tareas(\/[\w-]+\/(detener|entregar|seguir))?$/],
];

export const rutaEnNube = (method: string, path: string): boolean =>
  method === "OPTIONS" || RUTAS.some(([m, r]) => (m === method || (method === "HEAD" && m === "GET")) && r.test(path));
