# Diseño

Pantallas: tablero «Hermes v7 · Agentes y juntas» en el Estudio de Matiz (local; contiene datos de clientes y por eso no se copia al repo).

## D1. El frente es dato, no código
`~/.hermes-os/frentes.json`: `id`, `nombre`, `avatar`, `proyectos[]` (slugs del vault), `alias[]`, `noSoyYo[]`, `repos[]` (`ruta`, `base`), `alTerminarJunta`. Los repos arrancan de `resolveProjectRepos`; `base` se declara porque no siempre es `main`. Un proyecto pertenece a un solo frente; los que no tienen, a Hermes. Ningún nombre propio llega al código.

## D2. Una conversación por frente
Clave `frente:<id>` sobre lo que ya existe (`conversations.ts`, `chat-sessions.ts`). `StoredMessage` gana un campo opcional `card` (`junta`, `specs`, `corrida`, `repos`): los clientes viejos leen `content`, que siempre lleva el mismo hecho en texto. Pegar una transcripción en el compositor entra al ingest.

## D3. Copia de lectura, nunca `git pull`
Un `pull` en una carpeta con 31 archivos modificados puede chocar o mezclar trabajo. En su lugar:
- `git fetch --prune` en el clon del dueño: solo mueve `origin/*`.
- Worktree separado en `~/.hermes-os/repos/<frente>/<repo>`, en `origin/<base>` sin rama. El agente lee de ahí.
- El fetch corre en el proceso del agente, con `GIT_TERMINAL_PROMPT=0`, SSH en modo batch y límite de tiempo. El modelo nunca ve credenciales.
- Sin credencial o sin red: se conserva la última copia y se dice de qué fecha es.
Cadencia: cada 30 min, al abrir la conversación si pasaron 10, y siempre antes de escribir specs.

## D4. De junta a specs: pasos fijos, dos usos del modelo
Trabajo persistido en `~/.hermes-os/junta-specs/<meetingId>.json`, un paso a la vez, retomable e idempotente por junta:
1. **Repos** (sin modelo): D3.
2. **Inventario** (sin modelo): cambios activos por repo, avance de `tasks.md` y commits desde la junta anterior.
3. **Cruce** (modelo, una tool `record_meeting_work`): cada punto queda como `nuevo`, `amplia`, `ya_hecho`, `de_otro`, `pregunta` o `fuera_de_codigo`, citando la decisión, compromiso o accionable del acta. Sin cita válida se descarta (mismo patrón que `validatePrep`).
4. **Escritura** (modelo): worktree en la rama `specs/<fecha>-<junta>`. Herramientas: leer, buscar y escribir SOLO en `openspec/changes/**`. Sin Bash ni red: la transcripción es dato ajeno y podría traer instrucciones. Lee `CLAUDE.md` y `openspec/` del repo y sigue SU formato.
5. **Validación** (sin modelo): `openspec validate <cambio> --strict`. Si falla, dos intentos con los errores; después queda como borrador con el error a la vista.
6. **Entrega**: commit local y UN mensaje en la conversación.

Un repo sin `openspec/` conserva el flujo de accionables; no se inicializa sin permiso. Los archivos citan junta y fecha, no frases textuales ni datos de pacientes: la frase original solo se ve en la interfaz.
Ambos usos pasan por `trackedQuery` (`meetings.cross`, `meetings.specs`), con modelo del catálogo.

## D5. Autonomía
| Solo | Con un sí | Nunca |
|---|---|---|
| fetch, leer, specs en su rama, nota del proyecto, borradores de mensajes | implementar, push, PR, archivar, Linear | bases de datos, producción, carpeta de trabajo, mensajes a terceros |

Lo de «nunca» se aplica en `canUseTool` y en los permisos de la corrida, no solo en el prompt. Aprobar escribe quién y cuándo en `proposal.md`. Implementar usa `startClaudeRun` en un worktree `feat/<cambio>` y las aprobaciones existentes.

## D6. Nota del proyecto
Tras cada junta, el agente reescribe solo «Estado Actual» con fecha y fuentes. Guarda la versión anterior y la conversación ofrece deshacer. El resto de la nota es del dueño.

## D7. Interfaz
Barra: Empezar junta, agentes, Juntas, Agenda, ⌘K. Las vistas viejas conservan su ruta. Interruptor «Interfaz anterior» mientras dure la transición. «Empezar junta» propone el frente por calendario o por la conversación abierta, y se puede cambiar sin detener la grabación.

## D8. En vivo: una ayuda a la vez
Los motores no cambian; cambia lo que se muestra. Una ayuda grande; la siguiente espera a que se use, se descarte o pierda vigencia. Una pregunta directa al dueño pasa primero. El resto queda en el historial.

## D9. Dictado
Un solo hook reemplaza a `useSpeechDictation` y `useOfficeDictation`. Dos capas a la vez:
- **Texto en vivo** para ver que se oye bien.
- **Grabación local** por trozos en IndexedDB. Es la fuente del texto final y se borra al enviar o cancelar.
Al terminar, el agente transcribe con la cadena STT existente (`/office/dictate`, hoy con tope de 15 MB), aplica el vocabulario y ordena el texto con una llamada `dictation.clean` del nivel rápido. Si esa llamada falla o tarda, se entrega el texto literal.
El vocabulario sale de nombres de repos, cambios de OpenSpec, personas de las actas y alias del frente. Vive en `~/.hermes-os/`, nunca en el repo.
El motor en vivo se elige midiendo con dictados reales del dueño: palabras del vocabulario acertadas, demora y a dónde viaja el audio, porque se dicta sobre clientes.
Durante una junta el dictado se apaga: lo oirían todos y entraría al acta. Ahí se escribe.
Límite: una página web solo recibe el atajo si está en primer plano. Dictar sobre otras aplicaciones exige un programa aparte en macOS y queda fuera de este cambio.

## Riesgos
- **Spec bien escrita y equivocada.** Cita obligatoria, revisión una por una, medir cuántas se aprueban sin cambios.
- **Specs que se acumulan.** Primero se busca ampliar una existente; las terminadas se proponen para archivar.
- **Memoria y disco justos.** Un trabajo de specs a la vez; copias sin dependencias.
