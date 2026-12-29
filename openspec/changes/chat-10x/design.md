# Diseño

## Dónde vive el turno
`apps/agent/src/frentes/turnos.ts` lleva por agente `{ turno, cola }`. `correr.ts` ejecuta un mensaje con lo mismo que
`/v1/chat/completions`. Los dos caminos comparten la sesión viva del CLI, que ya atiende de a uno.

| Ruta | Qué hace |
|---|---|
| `GET /frentes/turnos/eventos` | SSE de todos los agentes: foto al conectar y luego eventos |
| `POST /frentes/:id/mensajes` | Envía; si está ocupado, encola. El `id` del cliente evita duplicados |
| `POST /frentes/:id/turno/detener` · `/reintentar` | Corta (la cola queda en pausa) · repite el que falló |
| `POST /frentes/:id/cola/seguir` | Reanuda una cola en pausa |
| `POST /frentes/:id/cola/:mid/ya` | Lo adelanta y corta lo que corre |
| `DELETE /frentes/:id/cola/:mid` | Lo quita y lo devuelve (para corregirlo) |

`aplicarEvento` (en `packages/shared`) es la única forma de cambiar el estado: la usan el agente y la web.

## Decisiones
- **Un solo SSE para todos los agentes**, abierto si la ventana se ve o si algo corre: el navegador admite 6 conexiones por servidor.
- **La cola en disco** (`.data/cola.json`), con el mensaje en curso. Tras un reinicio vuelve EN PAUSA: repetir solo podría hacer dos veces un cambio.
- **Pausa** no es un estado guardado: es «hay cola y nada corre». La causan detener, un error y un reinicio.
- **Razonamiento**: `thinking.display = "summarized"` solo en el chat. Es el resumen que entrega el modelo, no su texto crudo, y no cambia el costo. Se guardan hasta 6.000 caracteres por respuesta y se envían los de los últimos 40 mensajes.
- **Versión**: `/api/version` lee `BUILD_ID`. Nunca recarga sola con junta, clase, dictado o voz en curso.
