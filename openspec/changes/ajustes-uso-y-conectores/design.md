# Diseño

## Lo que ya existe
| Necesidad | Fuente |
|---|---|
| Semana y sesión del plan | `GET /office/plan-usage` (experimental en el SDK: si falla, la sección lo dice) |
| Gasto por tarea y modelo | `GET /usage/summary` |
| Gasto por agente | `project` ya viene en el 99 % de las llamadas (7 días con registro, 3.562 llamadas). Falta en `meetings.specs`, `dictation.clean` y `pulse` |

## Decisiones
1. **El agente se deduce al leer**, con `frenteOfProject(project)`. Mover un proyecto de agente reordena también el pasado, sin migrar nada.
2. **Los porcentajes por agente son del gasto de Hermes, no del límite del plan.** El plan también lo consumen Claude Code y otras apps, y no hay dato para repartirlo.
3. **Un registro de conectores** (`apps/agent/src/conectores/`): cada uno declara `id`, `nombre`, `probar()`, `lee`, `escribe` y cómo se conecta. La interfaz no conoce ninguno en particular.
4. **Probar es barato y con freno**: una llamada de lectura cada 10 minutos. Un permiso rechazado (`invalid_grant`, 401) pasa a «necesita algo de ti» y no se reintenta hasta reconectar.
5. **Quién lo usa se aplica en el servidor**, al armar las tools de cada agente. Un interruptor que solo ocultara un botón no protegería nada.
6. **Secretos**: `~/.hermes-os/secrets/` con permisos 600; nunca en la respuesta HTTP, el log ni el proceso hijo. Lo que hoy está en `.env` sigue ahí y se muestra como configurado.
7. **Apps nuevas por MCP remoto con OAuth**, detrás del mismo registro. Escribir siempre pregunta; leer no.
8. **Crear agente escribe `frentes.json`** con la escritura atómica que ya existe. Un proyecto pertenece a un solo agente: al elegirlo se avisa de dónde sale.

## Riesgo
Google suele vencer cada 7 días los permisos de una app OAuth en modo de prueba. Si es el caso, reconectar dura una semana: hay que confirmarlo y publicar la app antes de dar la fase 1 por cerrada.
