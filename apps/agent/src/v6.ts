/**
 * Puntos de montaje de v6 «Núcleo» (openspec/changes/v6-nucleo).
 *
 * index.ts llama a estas dos funciones y nada más: cada paquete llena SU archivo
 * de rutas y de jobs, así varias personas (o agentes) trabajan a la vez sin
 * tocar las 4.000 líneas de index.ts.
 */
import type { Hono } from "hono";
import { mountAparatosRoutes } from "./aparatos/routes.js";
import { mountConectoresRoutes } from "./conectores/index.js";
import { mountEnglishReviewRoutes } from "./english/review-routes.js";
import { mountDebtRoutes } from "./finance/debts-routes.js";
import { mountFinanceTodayRoutes } from "./finance/today-routes.js";
import { mountCandado } from "./frentes/candado.js";
import { registerFrentesJobs } from "./frentes/jobs.js";
import { mountPendientesRoutes } from "./frentes/pendientes.js";
import { mountFrentesRoutes } from "./frentes/routes.js";
import { mountTurnosRoutes } from "./frentes/turnos-routes.js";
import { mountFocusWeeklyRoutes } from "./focus/weekly-routes.js";
import { mountJuntaChatRoutes } from "./meetings/chat-routes.js";
import { mountMeetingPrepRoutes } from "./meetings/prep-routes.js";
import { registerMemoriaJobs } from "./memoria/jobs.js";
import { mountMemoriaRoutes } from "./memoria/routes.js";
import { mountAhoraRoutes, registerAhoraJobs } from "./phone/ahora.js";
import { mountNubeRoutes } from "./nube/routes.js";
import { iniciarCharlas } from "./nube/charlas.js";
import { registerPulseJobs } from "./pulso/jobs.js";
import { mountPulseRoutes } from "./pulso/routes.js";
import { mountUsageRoutes } from "./usage-routes.js";

export function mountV6Routes(app: Hono): void {
  mountCandado(app);
  mountUsageRoutes(app);
  mountMemoriaRoutes(app);
  mountMeetingPrepRoutes(app);
  mountJuntaChatRoutes(app);
  mountEnglishReviewRoutes(app);
  mountFinanceTodayRoutes(app);
  mountDebtRoutes(app);
  mountFocusWeeklyRoutes(app);
  mountPulseRoutes(app);
  mountFrentesRoutes(app);
  mountPendientesRoutes(app);
  mountTurnosRoutes(app);
  mountConectoresRoutes(app);
  mountAhoraRoutes(app);
  mountNubeRoutes(app);
  mountAparatosRoutes(app);
}

/** Se llama junto a los demás registerJob: con HERMES_JOBS=off no corre nada. */
export function registerV6Jobs(): void {
  registerMemoriaJobs();
  registerPulseJobs();
  registerFrentesJobs();
  registerAhoraJobs();
  iniciarCharlas();
}
