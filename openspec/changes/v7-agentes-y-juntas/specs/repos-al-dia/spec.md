# Capacidad: repos al día

## ADDED Requirements

### Requirement: Lo último sin pedirlo
Hermes DEBE (MUST) traer lo último de los repos de cada frente de forma periódica y siempre antes de escribir specs.

#### Scenario: Termina una junta
- **WHEN** queda lista el acta de un frente con repos
- **THEN** sus repos se actualizan antes de cruzar lo acordado

#### Scenario: No se pudo actualizar
- **WHEN** falla la red o falta la credencial
- **THEN** se usa la última copia y la conversación dice qué repo falló y de cuándo es la copia

### Requirement: La carpeta de trabajo no se toca
Hermes DEBE (MUST) leer de una copia propia y NO DEBE (MUST NOT) cambiar rama, archivos ni índice de la carpeta del dueño.

#### Scenario: Cambios sin commitear
- **WHEN** la carpeta del dueño tiene cambios sin commitear y está atrasada
- **THEN** la copia queda al día y la carpeta queda exactamente igual

#### Scenario: Aviso de atraso
- **WHEN** la carpeta del dueño está atrás de la rama base
- **THEN** la ficha del agente muestra cuántos commits le faltan
