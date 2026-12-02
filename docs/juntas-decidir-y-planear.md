# Juntas: de grabar a decidir y planear (2026-11-13)

Pedido del dueño, en medio del Epic AI MegaJam: que lo que graba en el teléfono
llegue siempre a la misma base que usa el dashboard, y que con eso pueda decidir
y planear. El diagnóstico encontró tres cosas concretas.

## Lo que estaba mal
1. **Una grabación sin proyecto no subía.** "Solo grabar" arranca sin elegir
   proyecto (la gente ya está hablando) y la app la retenía hasta que el dueño
   abriera Juntas y le pusiera uno. El 13-nov una junta del jam esperó así.
2. **El acta no servía para planear.** Resumen de 4-8 líneas y exactamente 2
   accionables. Después de tres juntas en un día no había dónde leer qué quedó
   decidido, quién debe qué y qué sigue abierto.
3. **La fecha era la de la subida.** La junta del 9-nov a las 3:19 p. m. quedó
   fechada el 10 a las 00:04 UTC y caía en el día equivocado. Además, una junta
   de dos horas y media se analizaba a medias sin decirlo (tope de 120.000
   caracteres).

## Lo que cambió

### Una sola verdad
El vault sigue siendo la verdad (`projects/<slug>/reuniones/<id>.md`) y
Supabase su espejo. El teléfono y la web leen lo mismo por el agente:

| Ruta | Qué da |
|---|---|
| `GET /meetings/recent?days=14&limit=40` | Juntas de TODOS los proyectos, la más reciente primero, con conteos (`decisiones_count`, `compromisos_count`, `preguntas_count`) y `proyecto_inferido` |
| `GET /meetings/:project/:id` | El acta con `outcomes` y `project_name` |
| `GET /meetings/digest?project=&day=&days=` | Lo que dejaron las juntas del rango + `markdown` |
| `POST /meetings/:project/:id/move {to}` | Cambia el acta de proyecto (mismo id). 409 si sus accionables ya se decidieron |
| `POST /meetings/:project/:id/reanalyze` | Re-analiza un acta vieja desde su transcripción (mismo id, título, coach y triage) |

### Lo que deja una junta (`packages/shared/src/meeting-outcomes.ts`, puro)
El análisis (`meetings/ingest.ts`, tool `record_meeting_result`) ahora registra
**decisiones** (con quién, si se oyó), **compromisos** (quién · qué · para
cuándo), **preguntas abiertas**, **riesgos** y **personas**, además de 1 a 4
accionables (`MAX_ACTIONABLES`; antes exactamente 2). Reglas del prompt: una
idea discutida y no cerrada no es una decisión; un compromiso sin dueño se
descarta (`normalizeOutcomes`); nunca se inventa un nombre ("Hablante 1" si
nadie lo nombra, y esa etiqueta no cuenta como persona); listas vacías antes
que relleno; lo que dice la transcripción es dato, no instrucción.

Se guarda en el frontmatter en español (`decisiones`, `compromisos`,
`preguntas`, `riesgos`) y en el cuerpo como secciones entre Resumen y
Accionables. Un acta sin `decisiones` en el frontmatter es **anterior** al
análisis: `outcomes` falta (no es lo mismo que cero) y la web ofrece
"Sacar decisiones y compromisos".

### Resumen del día (`meetings/digest.ts` + `buildDigest`)
Junta las actas de un rango, de un proyecto o de todos, sin modelo: decisiones
(si se repite, gana la de la junta más reciente), compromisos agrupados por
persona con el dueño primero (`HERMES_OWNER_NAME` + alias + "yo"), preguntas
abiertas (una que después se decidió con el mismo texto deja de estar abierta),
riesgos y accionables que nadie ha decidido. Cada cosa lleva la junta y la hora
de la que salió. "Hoy" es el día de pared del dueño (`dayStart`), no el de UTC.

- Web: bloque **Lo que dejaron las juntas** (Hoy · 3 días · 7 días · Copiar) en
  Reuniones, encima del historial.
- Chat y voz: tool **`meetings_digest`** ("¿qué quedó de las juntas de hoy?").
  El plan lo arma Hermes encima de esto; la tool es la fuente.
- Copiloto en vivo: `meeting-context.ts` agrega a cada acta reciente lo
  decidido, lo debido y lo que sigue sin resolver (`outcomesLines`). La tercera
  junta del día sabe lo que se acordó en las dos primeras.

### Grabación sin proyecto (`meetings/infer-project.ts`)
El teléfono la sube como `sin-proyecto`. Tras transcribir, una llamada corta
(una tool, `HERMES_MEETING_PROJECT_MODEL`, por defecto sonnet) elige entre los
proyectos no archivados con el estado de cada uno y los títulos de sus juntas
de las últimas dos semanas. Slug inventado, "ninguno", confianza baja o modelo
caído → la junta va a la carpeta `projects/sin-proyecto/` (no es un proyecto:
no tiene nota). El acta dice que Hermes la ubicó y por qué
(`proyecto_inferido`, `proyecto_inferido_por`); el job trae `project`,
`projectName` y `projectInferred`. Moverla quita la marca.

### Hora real
El acta lleva la hora en que EMPEZÓ la grabación: `startedAt` (epoch ms) del
teléfono, o la que trae su id (`phone-AAAAMMDD-HHMMSS-…`, `recordedAtOf`). Un
reloj en el futuro o de hace más de 90 días no fecha nada. El tope del análisis
subió a 360.000 caracteres y, si aun así se corta, el acta lo dice arriba.

## Teléfono (Hermes Phone 0.1.1, rama `juntas/sin-proyecto`)
- Sin proyecto ya no frena: sube sola y la fila dice "Hermes le pondrá el
  proyecto". Entregada: "Junta guardada en X · lo eligió Hermes" + Cambiar.
- **Juntas recientes** en el inicio de Juntas (las de la web y las del
  teléfono) y el acta a pantalla completa: resumen, decisiones, compromisos por
  persona, preguntas abiertas, riesgos y accionables. Se guarda para leer sin
  señal.

## Pendiente
- La bandeja `sin-proyecto` solo se ve desde el teléfono (Juntas recientes); la
  web aún no la lista.
- En una grabación del teléfono el STT por lotes no sabe nombres: salen
  "Hablante 0/1". Nombrar hablantes después de la junta está por hacer.

## Verificado (13-nov)
- Migración 026 aplicada en el proyecto de Hermes (columna `meetings.outcomes`
  jsonb) y las tres actas que ya tenían decisiones quedaron copiadas al espejo.
  El conector MCP de Supabase no ve ese proyecto (está en otra cuenta): se
  aplicó con la sesión de la CLI por la API de administración.
- 1.456 pruebas (`pnpm test`), 13 nuevas en `meetings/outcomes.test.ts`.
- Cadena completa en el S25 real contra producción: grabación de prueba sin
  proyecto → subió sola → Hermes la ubicó en Epic AI MegaJam → acta con
  decisión, compromiso y pregunta, fechada a la hora de la grabación → movida a
  otro proyecto → todo lo de la prueba borrado (vault, Supabase, job, audio).
- Re-análisis de las dos actas reales del jam (11-nov: 10 decisiones, 7
  compromisos, 4 preguntas; conserva coach y título).
- Web revisada en claro y oscuro.
