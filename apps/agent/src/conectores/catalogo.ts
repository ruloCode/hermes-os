/**
 * Apps que se pueden conectar: el servidor MCP oficial de cada servicio.
 *
 * Solo entran las que aceptan registrar a Hermes solas (OAuth con registro
 * dinámico), comprobado el 2026-12-23. Slack, Asana y GitHub piden crear antes
 * una aplicación propia, y Figma rechaza clientes que no conoce: un «Conectar»
 * que no funciona es peor que no tenerlo.
 */
import type { CategoriaConector } from "@hermes/shared";

export interface AppCatalogo {
  id: string;
  nombre: string;
  resumen: string;
  categoria: CategoriaConector;
  url: string;
  /** Antes de conectarla no se conocen sus herramientas: esto es lo que ofrece. */
  puede: { texto: string; escribe: boolean }[];
}

const lee = (texto: string) => ({ texto, escribe: false });
const cambia = (texto: string) => ({ texto, escribe: true });

export const CATALOGO: AppCatalogo[] = [
  { id: "notion", nombre: "Notion", resumen: "Busca, lee y crea páginas y bases de datos", categoria: "trabajo", url: "https://mcp.notion.com/mcp", puede: [lee("Buscar y leer páginas y bases de datos"), cambia("Crear y actualizar páginas y registros"), cambia("Dejar comentarios")] },
  { id: "atlassian", nombre: "Jira y Confluence", resumen: "Tareas de Jira y páginas de Confluence", categoria: "trabajo", url: "https://mcp.atlassian.com/v1/mcp", puede: [lee("Buscar tareas y páginas"), cambia("Crear y mover tareas"), cambia("Escribir páginas")] },
  { id: "clickup", nombre: "ClickUp", resumen: "Tareas, listas y documentos", categoria: "trabajo", url: "https://mcp.clickup.com/mcp", puede: [lee("Buscar tareas y documentos"), cambia("Crear y cambiar tareas")] },
  { id: "monday", nombre: "monday.com", resumen: "Tableros y elementos de trabajo", categoria: "trabajo", url: "https://mcp.monday.com/mcp", puede: [lee("Leer tableros"), cambia("Crear y cambiar elementos")] },
  { id: "airtable", nombre: "Airtable", resumen: "Bases, tablas y registros", categoria: "trabajo", url: "https://mcp.airtable.com/mcp", puede: [lee("Leer bases y registros"), cambia("Crear y cambiar registros")] },
  { id: "granola", nombre: "Granola", resumen: "Notas de reuniones", categoria: "trabajo", url: "https://mcp.granola.ai/mcp", puede: [lee("Buscar y leer notas de reuniones")] },
  { id: "canva", nombre: "Canva", resumen: "Busca, crea y exporta diseños", categoria: "trabajo", url: "https://mcp.canva.com/mcp", puede: [lee("Buscar diseños"), cambia("Crear y editar diseños")] },
  { id: "vercel", nombre: "Vercel", resumen: "Proyectos, despliegues y registros", categoria: "desarrollo", url: "https://mcp.vercel.com", puede: [lee("Ver proyectos y despliegues"), lee("Leer los registros de un despliegue"), cambia("Desplegar")] },
  { id: "supabase", nombre: "Supabase", resumen: "Bases de datos, registros y funciones", categoria: "desarrollo", url: "https://mcp.supabase.com/mcp", puede: [lee("Ver proyectos, tablas y registros"), cambia("Ejecutar SQL y migraciones")] },
  { id: "sentry", nombre: "Sentry", resumen: "Errores de tus aplicaciones", categoria: "desarrollo", url: "https://mcp.sentry.dev/mcp", puede: [lee("Buscar errores y ver su detalle"), cambia("Asignar y resolver errores")] },
  { id: "gitlab", nombre: "GitLab", resumen: "Repositorios, issues y merge requests", categoria: "desarrollo", url: "https://gitlab.com/api/v4/mcp", puede: [lee("Ver issues, merge requests y pipelines"), cambia("Crear issues y merge requests")] },
  { id: "cloudflare", nombre: "Cloudflare", resumen: "Dominios, Workers y configuración", categoria: "desarrollo", url: "https://mcp.cloudflare.com/mcp", puede: [lee("Consultar tu cuenta"), cambia("Cambiar la configuración")] },
  { id: "posthog", nombre: "PostHog", resumen: "Métricas y uso de tu producto", categoria: "desarrollo", url: "https://mcp.posthog.com/mcp", puede: [lee("Consultar métricas y tableros"), cambia("Crear tableros y experimentos")] },
  { id: "stripe", nombre: "Stripe", resumen: "Clientes, pagos y suscripciones", categoria: "negocio", url: "https://mcp.stripe.com", puede: [lee("Consultar clientes y pagos"), cambia("Crear productos, precios y facturas")] },
  { id: "paypal", nombre: "PayPal", resumen: "Facturas, pagos y movimientos", categoria: "negocio", url: "https://mcp.paypal.com/mcp", puede: [lee("Consultar movimientos"), cambia("Crear y enviar facturas")] },
  { id: "intercom", nombre: "Intercom", resumen: "Conversaciones y contactos de clientes", categoria: "negocio", url: "https://mcp.intercom.com/mcp", puede: [lee("Buscar conversaciones y contactos")] },
];
