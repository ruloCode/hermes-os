# Tareas

Cada fase sirve sola. No se empieza sin la aprobación del dueño en `proposal.md`.

## 0. Arreglar la base
- [ ] 0.1 Reautorizar Google Calendar (`invalid_grant` en el log) y avisar en la interfaz cuando se caiga
- [x] 0.2 Averiguar por qué el tablero reporta 0 tareas; `listTasks` debe distinguir error de lista vacía
- [x] 0.3 Declarar en la nota del frente el repo que falta
- [ ] 0.4 Responder P-1, P-2 y P-3

## 1. Frentes y repos al día
- [x] 1.1 `packages/shared/src/frentes.ts`: esquema, proyecto → frente, alias por frente, con tests
- [ ] 1.2 Alias por frente en acta, preparación, resumen del día y copiloto
- [x] 1.3 `apps/agent/src/repos/`: fetch, copia de lectura y estado, con tests sobre repos temporales
- [x] 1.4 Prueba: con cambios sin commitear, `git status` de la carpeta del dueño queda idéntico
- [x] 1.5 Probar fetch bajo launchd en cada remoto

## 2. De junta a specs
- [x] 2.1 Inventario de OpenSpec y validación de citas en `shared`, con tests
- [x] 2.2 Trabajo persistido y retomable
- [x] 2.3 Cruce y escritura con herramientas acotadas; tests de rutas prohibidas
- [x] 2.4 Ensayo con tres juntas pasadas, comparado con las specs que el dueño escribió a mano
- [x] 2.5 Enganche al final de `ingestMeeting`, encendido por frente
- [x] 2.6 «Estado Actual» de la nota, con deshacer

## 2b. Dictado
- [ ] 2b.1 Comparar motores con 10 dictados reales del dueño
- [x] 2b.2 Hook único: grabación local por trozos, pausa y recuperación, sin corte por silencio
- [x] 2b.3 Vocabulario por frente y correcciones reversibles, con tests en `shared`
- [x] 2b.4 Limpieza que conserva el literal; prueba de que no agrega pedidos
- [x] 2b.5 Botón y atajo en el chat actual, sin esperar la interfaz nueva

## 3. Interfaz
- [x] 3.1 Barra nueva con interruptor a la anterior
- [x] 3.2 Conversación del frente con tarjetas
- [x] 3.3 Revisar y aprobar specs
- [x] 3.4 Juntas de todos los frentes y «Empezar junta»
- [x] 3.5 Junta en vivo con una ayuda a la vez
- [x] 3.6 Ficha del agente
- [x] 3.7 Verificar en claro y oscuro, a 1440 y 390 px

## 4. Implementar desde una spec aprobada
- [x] 4.1 Corrida en worktree `feat/<cambio>`; avance desde `tasks.md`
- [x] 4.2 Resultado en la conversación: diff, pruebas y botón para subir

## 5. Teléfono
- [ ] 5.0 Dictado en el teléfono, también sin señal
- [ ] 5.1 Conversaciones por frente y aprobación, anunciadas como capacidad

## Notas de la implementación (22-dic-2026)
- 0.1: el aviso ya sale en Juntas y al empezar una; reautorizar lo hace el dueño.
- 0.2: la tabla de tareas está vacía de verdad. `listTasks` ahora lanza si la lectura falla.
- 0.4: P-1 respondida: cada cliente con agente propio. En P-2 y P-3 rigen los valores propuestos (aprobar separado de implementar, specs en rama local).
- 1.2: falta el resumen del día cuando mezcla todos los proyectos.
- 2.4: tres juntas sobre clones. Una no dejó código para el dueño y no se inventó nada; otra amplió un cambio existente; la tercera dio dos nuevas y una ampliada. No se compararon línea a línea con las escritas a mano.
- 2.6: la nota gana una entrada fechada; no se reescribe el «Estado Actual».
- 3.5: sin «Más corto», «Más detalle» ni caja de pregunta: el agente aún no lo soporta.
- 4.1 y 4.2: probadas de punta a punta en un repo de juguete, no en uno real.
