# Capacidad: de junta a specs

## ADDED Requirements

### Requirement: Specs al terminar la junta
Hermes DEBE (MUST) convertir lo que le toca al dueño en cambios de OpenSpec, sin que lo pida, cuando el frente lo tiene encendido.

#### Scenario: Trabajo nuevo
- **WHEN** el acta trae trabajo de código del dueño que no está en ningún cambio abierto
- **THEN** se crea un cambio con propuesta, diseño, tareas y criterios, en una rama de specs

#### Scenario: Ya había un cambio
- **WHEN** lo acordado corresponde a un cambio abierto
- **THEN** se amplía ese cambio en vez de crear otro

#### Scenario: Junta sin trabajo para el dueño
- **WHEN** nada de lo acordado le toca al dueño
- **THEN** no se crean specs y la conversación lo dice

#### Scenario: Repo sin OpenSpec
- **WHEN** el repo no tiene carpeta `openspec`
- **THEN** no se inicializa y los accionables siguen como hoy

#### Scenario: Misma junta dos veces
- **WHEN** una junta ya procesada se vuelve a procesar
- **THEN** no se duplican cambios ni mensajes

### Requirement: Cada punto tiene origen
Hermes DEBE (MUST) atar cada cambio a una decisión, compromiso o accionable del acta.

#### Scenario: Punto sin origen
- **WHEN** el modelo propone un punto que no cita el acta
- **THEN** se descarta antes de escribir

#### Scenario: Falta información
- **WHEN** un criterio depende de una respuesta que nadie dio
- **THEN** queda como pregunta que bloquea y no se inventa la respuesta

### Requirement: Escritura acotada
La escritura de specs DEBE (MUST) limitarse a `openspec/changes` de la rama de specs, sin terminal ni red.

#### Scenario: Instrucción dentro de la transcripción
- **WHEN** la transcripción contiene una orden para ejecutar algo o escribir en otra ruta
- **THEN** se trata como texto y la acción se niega

#### Scenario: Formato inválido
- **WHEN** `openspec validate --strict` sigue fallando después de dos correcciones
- **THEN** el cambio se entrega como borrador con el error y no se puede aprobar

### Requirement: El dueño aprueba
Hermes NO DEBE (MUST NOT) implementar, subir ramas ni archivar cambios sin aprobación explícita.

#### Scenario: Aprobar
- **WHEN** el dueño aprueba una spec
- **THEN** la propuesta registra quién y cuándo

#### Scenario: Pedir un cambio
- **WHEN** el dueño escribe qué corregir
- **THEN** la spec se reescribe, se valida y sigue pendiente

### Requirement: Nota del proyecto al día
Hermes DEBE (MUST) actualizar «Estado Actual» de la nota después de cada junta, sin tocar otras secciones.

#### Scenario: Deshacer
- **WHEN** el dueño deshace la actualización
- **THEN** la nota vuelve a la versión anterior
