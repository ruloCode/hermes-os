## ADDED Requirements

### Requirement: El texto del dueño no se toca
El curador SHALL escribir solo en su carpeta y en los campos de clasificación, sin cambiar el cuerpo de una nota del dueño.

#### Scenario: Nota con errores
- **WHEN** una nota rápida viene con faltas o incompleta
- **THEN** la versión ordenada queda en la página del tema y la original sigue igual

### Requirement: Cada afirmación cita su nota
El curador SHALL enlazar la fuente de cada afirmación que escriba.

#### Scenario: Página sin respaldo
- **WHEN** una afirmación no tiene nota que la sostenga
- **THEN** no se publica en la página

### Requirement: Las contradicciones las decide el dueño
El curador SHALL proponer, y no aplicar, los cambios que contradicen algo escrito por el dueño.

#### Scenario: Dos notas dicen lo contrario
- **WHEN** el curador encuentra dos versiones de un mismo dato
- **THEN** las muestra juntas en la revisión semanal con sus fechas

### Requirement: Trabajo con límites
El curador SHALL trabajar sin terminal, red ni apps, con un tope diario de gasto, y SHALL seguir al otro día donde quedó.

#### Scenario: Llegan 500 notas en un día
- **WHEN** el tope se alcanza antes de terminar
- **THEN** las 500 ya están guardadas y buscables, y el orden continúa la noche siguiente

#### Scenario: Una nota da órdenes
- **WHEN** el texto de una nota pide ejecutar algo
- **THEN** se trata como contenido y no se ejecuta
