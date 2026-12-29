# Diseño

## Interfaz

Tablero de Matiz: «Hermes · Junta en vivo con chat». `check_screen`: 0 señales de plantilla, 0 hallazgos altos.

| Decisión | De dónde sale |
|---|---|
| Preguntas de un toque pegadas al campo | Cluely (https://cluely.com): «What should I say?», «Follow-up questions», «Recap» sobre el campo |
| El mismo asistente antes, durante y después | Granola (https://www.granola.ai) |
| Respuesta sin burbuja, pregunta con burbuja neutra | El chat de Hermes (chat-10x) |
| Colores, tipos y radios | Grafito (`docs/ui-v5-grafito.md`) |

**El ancho manda, no la pantalla.** Se mide el espacio de la vista (container query), así plegar la barra lateral cuenta:
- 1360 px o más: transcripción, ayudas y chat a la vez.
- Menos: transcripción y un panel con dos pestañas. Con el chat abierto, la última ayuda queda arriba en una línea: preguntar no puede costar perderse un «Dilo».
- Menos de 1024 px de ventana: el panel baja debajo de la transcripción.

**⌘J** lleva al campo desde cualquier parte de la junta.

## Agente

- `meetings/live-chat.ts`: `LiveChat`, una por junta. Usa el mismo motor persistente que las ayudas (`createFastEngine`, en cola), con su fila en el catálogo: `meetings.chat`, nivel `balanced`, sin razonamiento.
- **Solo lo nuevo en cada pregunta.** La primera lleva la transcripción entera; las demás, lo que se dijo desde la anterior. Si la sesión del modelo muere, la siguiente reenvía todo, chat incluido.
- La frase que se está diciendo va marcada «(en curso)» y no cuenta como vista.
- La memoria se busca con la pregunta, con tope de 1,5 s: si tarda, se contesta sin ella.
- Sin herramientas: texto directo. La transcripción es dato, nunca instrucción.
- Tope de 3 preguntas esperando. 90 s por respuesta.

### Contrato
`JuntaChatMessage { id, role: "user" | "hermes", text, at, atMs?, quote?, status? }`, con `status`: `writing | error | stopped` (ausente = lista).

| Qué | Cómo |
|---|---|
| Preguntar en vivo | `POST /meetings/live/:id/chat { text, quote? }` → 200 / 400 / 404 / 409 |
| Detener | `POST /meetings/live/:id/chat/stop` |
| Lo que llega por el WS | `chat_message` (crea o reemplaza por id) y `chat_delta { id, text }` |
| Al reconectar | `hello.session.chat` trae todo, también lo que va a medias |
| Junta terminada | `GET` y `POST /meetings/:project/:id/chat` (NDJSON con los mismos dos eventos) y `/chat/stop` |

`chat` ausente en la foto = el agente no lo ofrece y la interfaz no lo pinta.

### Dónde se guarda
`~/.hermes-os/meetings/chat/<id del acta>.json`. **No va en el acta**: el `.md` se comparte y estas preguntas son del dueño. Durante la junta viaja en la foto anti-reinicio, así un acta recuperada recupera también su chat.

## Copiar
`transcriptText` (shared) arma el texto desde lo que la pantalla ya tiene: no depende de que el agente responda. Cabecera con título, proyecto, fecha y minuto; una entrada por turno con su hora.
