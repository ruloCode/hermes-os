# Agentes por frente (interfaz v7)

> Cuándo leerlo: la pantalla de inicio, la barra de agentes, el dictado, los repos al día o las specs que salen de una junta.

Un agente por frente de trabajo, cada uno con UNA conversación. Diseño y porqués: `openspec/changes/v7-agentes-y-juntas/`.

## Piezas
- **Configuración**: `~/.hermes-os/frentes.json` (nombre, avatar, proyectos del vault, `alias` del dueño, `noSoyYo`, `repos[{ruta, rama?}]`, `alTerminarJunta`). Un proyecto sin frente cae en «Hermes» (general). Los alias por frente mandan sobre `OWNER_ALIASES`: `ownerFor(project)`.
- **Agente** (`apps/agent/src/frentes/`): `store`, `repos` (fetch + worktree suelto en `~/.hermes-os/repos/`), `scope` (qué puede leer y escribir), `conversation`, `dictation`, `junta-specs`, `escribir`, `decidir`, `nota`, `routes`, `jobs`. Puro en `packages/shared/src/{frentes,junta-trabajo,live-focus}.ts`.
- **Web**: `state/{Frentes,Dictation,Juntas}Provider`, `components/frentes/`, `components/juntas/`, `components/live/LiveFocus.tsx`. «Interfaz anterior» está en Ajustes → General (`localStorage.hermes_ui`).
- **Ajustes** (`components/ajustes/`): una ventana con General, Agentes, Conectores y Uso; se abre con los tres puntos de la barra o ⌘K (`ws.setAjustes("uso")` va directo). **Uso** junta dos fuentes que fallan por separado: el límite del plan (`GET /office/plan-usage`) y el reparto de lo que gastó Hermes (`GET /usage/reparto`, lógica en `packages/shared/src/uso-reparto.ts`). Para que una llamada nueva cuente a un agente, pasa `project` o `frente` en el tercer argumento de `trackedQuery`; una función nueva cae en «De fondo» hasta que gane su línea en `TAREAS`.
- **Servidor de un frente** (`frentes/servidor.ts`): `servidor` en `frentes.json` (`nombre`, `host`, `usuario`, `llave`, `acciones[]`, `notas`) le da a ESE agente la tool `servidor`: órdenes de una lista por SSH con llave propia, nunca una terminal. Los permisos y las aprobaciones los impone el servidor (comando forzado); código 2 = rechazada, no se busca otra vía. Lo que pasa de 75 s sigue solo y el resultado llega a la conversación.
- **Adjuntos** (`frentes/adjuntos.ts`): se suben al agregarlos (`POST /frentes/:id/adjuntos`) a `~/.hermes-os/adjuntos/<frente>/`; el mensaje solo lleva sus ids y el modelo los abre con Read, dentro del alcance de su agente. El tipo se decide por el contenido. HEIC/TIFF pasan a JPG (`sips`) y Word a texto (`textutil`), solo en macOS. Lo enviado ya no se borra; lo quitado antes de enviar, sí.
- **Modelo por conversación**: `chatModelChoices()` en `agent/models.ts`, aparte de los niveles (agregar uno no cambia ninguna función). La elección es por agente y vive en el navegador (`localStorage.hermes_modelos`); viaja como `modelo` en `/v1/chat/completions`. Cambiarlo abre otro proceso que retoma la misma conversación.
- **Conectores** (`apps/agent/src/conectores/`): cada servicio declara `falta()`, `probar()` y qué puede hacer; agregar uno es agregar una entrada en `index.ts`, la interfaz no cambia. Se prueba como mucho cada 10 min. `PermisoRechazado` = «necesita algo de ti» y no se reintenta hasta reconectar; cualquier otro error = «no responde» y se vuelve a probar solo. La barra pinta un punto ámbar si alguno necesita algo.
- **Permiso de Google** (`google-auth.ts`): uno solo para Calendar, Gmail y YouTube, en `~/.hermes-os/secrets/google.json` (el del `.env` es respaldo). Todo el que hable con Google pide `googleAuth.accessToken()`; nunca renueva por su cuenta. «Reconectar» vuelve a `localhost:8788`, así que se hace en la máquina del agente.

## Reglas
- **La carpeta de trabajo del dueño no se toca**: ni checkout, ni pull, ni stash. Solo se hace `fetch` y se lee de una copia propia. No se usa `git worktree prune`: olvidaría worktrees del dueño en discos desconectados.
- **Junta → specs**: trabajo persistido en `~/.hermes-os/junta-specs/` y retomable. Cruza el acta con los repos, escribe en una rama `specs/<fecha>-<cambio>` (local, sin subir), valida con `openspec validate --strict` y publica una tarjeta. Si la junta no dejó código para el dueño, lo dice y no inventa specs. `alTerminarJunta: true` lo hace solo; si no, el botón está en la tarjeta de la junta.
- **La nota del proyecto** recibe una entrada fechada en «Estado Actual»; no se reescribe lo que había. «Deshacer» quita exactamente esa entrada.
- **Aprobar no es implementar**: son dos botones. Implementar corre `claude -p` en `.trabajo/<repo>--<cambio>`, rama `feat/<cambio>`, con una lista corta de comandos permitidos (`PERMITIDO` en `decidir.ts`: probar y hacer commit) y push/despliegue negados. Sin esa lista los comandos piden permiso en la Oficina y, si nadie mira, se niegan: el código quedaba escrito sin probar y sin commit.
- **«Implementada» lo deciden las tareas y los commits**, no que la corrida haya acabado. Con tareas sin marcar, sin commits o con archivos sueltos queda «a medias» y se puede reintentar.
- **Subir** es un clic del dueño: solo la rama `feat/…`, sin forzar, con los hooks del repo.
- **Dictado**: graba local, transcribe la grabación completa y muestra el literal. ⌥Espacio dicta sobre lo que esté a la vista (conversación o spec).

## Ensayo sin tocar nada real
Además de lo de `CLAUDE.md`: `HERMES_FRENTES_DIR` (estado de los frentes), `HERMES_DATA_DIR` (conversaciones), `VAULT_PATH` (copia del vault), `NEXT_PUBLIC_SUPABASE_URL=` vacío y clones en los `repos` de ese `frentes.json`.
