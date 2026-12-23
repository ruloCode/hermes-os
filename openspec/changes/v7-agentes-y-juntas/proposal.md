# v7: un agente por frente y juntas que terminan en specs

Fecha: 2026-12-22 · Estado: **aprobada por el dueño el 22-dic-2026; en la Mac implementada salvo lo sin marcar en `tasks.md`**

## Why

Lo que más se usa de Hermes son las juntas, y ahí se rompe la cadena. Medido el 22-dic:

| Hallazgo | Evidencia |
|---|---|
| Las juntas son el producto | 211 actas desde julio; dos frentes de cliente suman 111. Casi todas las llamadas al modelo registradas en diciembre son del copiloto |
| El trabajo muere en el acta | 247 accionables en esos dos frentes; el tablero de Hermes reporta 0 tareas |
| El puente lo hace el dueño | Copia la transcripción a otro agente, pide actualizar ramas y pide la spec. En sus repos hay specs que citan cuatro juntas de diciembre (11, 16, 17 y 21), todas armadas fuera de Hermes |
| Los agentes leen código viejo | Un repo está 69 commits atrás con 31 archivos sin commitear; otros dos, 16 y 21 atrás |
| El contexto del proyecto está viejo | La nota de un frente es del 4-nov y hubo 27 juntas después |
| Falta un repo | El repo de ese frente con más specs activas no está en `repos:` de su nota, así que Hermes no lo ve |
| Hermes no reconoce al dueño | Los alias son globales. En un frente lo llaman con un nombre que no está en la lista, y uno de los alias configurados es allí otra persona |
| La interfaz pide decidir antes de empezar | 17 destinos en la barra; «Reuniones» abre con un selector de más de 25 proyectos |
| En vivo hay demasiada ayuda | 277 sugerencias en 71 minutos: una cada 15 segundos |
| El dictado es frágil | El chat usa el reconocedor del navegador, sin vocabulario de proyecto, sin guardar audio y sin plan B si falla. El de la Oficina se cierra tras 1,6 s de silencio. En el pedido de este cambio, dictado, llegaron mal tres términos clave |

## What Changes

1. **Frentes**: un agente por frente de trabajo, con UNA conversación, sus proyectos, sus repos, sus alias y su nivel de autonomía.
2. **Repos al día**: Hermes trae lo último solo y lee de una copia propia. La carpeta de trabajo del dueño no se toca.
3. **De junta a specs**: al quedar el acta, el agente cruza lo acordado con el código y con los cambios abiertos de OpenSpec, y deja las specs escritas y validadas en una rama. El dueño aprueba.
4. **Dictado**: acción principal en escritorio y teléfono; no se corta, no se pierde y conoce los nombres de cada frente.
5. **Interfaz**: lista de agentes, conversación y un botón «Empezar junta». Lo demás sigue existiendo en ⌘K.

## Capabilities

### New Capabilities
- `frentes`, `repos-al-dia`, `junta-a-specs`, `dictado`, `interfaz`

### Modified Capabilities
- Ninguna en `openspec/specs/`.

## Qué no cambia

- Vault, actas, copiloto, ingest y rutas actuales siguen iguales; las vistas de vida, aprender y crear no se borran.
- Hermes no despliega, no toca bases de datos y no envía mensajes a terceros.
- La marca Grafito (colores, Geist) se queda.

## Impact

- Agente: módulos nuevos `frentes/`, `repos/` y `meetings/to-specs.ts`; enganche al final de `ingestMeeting`.
- Web: barra lateral, vista de conversación, juntas, revisión de specs, junta en vivo.
- Requiere el CLI `openspec` en la máquina. Sin dependencias npm nuevas ni migración de base de datos.
- Disco: una copia de lectura por repo, sin `node_modules`. El SSD está al 91 %.

## Decisiones que faltan

- P-1. Qué proyectos con juntas recientes merecen frente propio y cuáles van en «Personales».
- P-2. Si aprobar una spec la implementa de una vez o son dos pasos. Propuesto: dos botones.
- P-3. Si las specs se quedan en rama local o se suben para el equipo. Propuesto: local hasta un sí.
