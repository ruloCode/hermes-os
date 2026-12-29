## ADDED Requirements

### Requirement: Historial de cada nota
El sistema SHALL guardar una versión de cada nota creada, cambiada, movida o borrada, sin reescribir el historial.

#### Scenario: Borrado por error
- **WHEN** una nota se borra y el dueño la pide de vuelta
- **THEN** se recupera en su última versión y en su misma carpeta

### Requirement: Dos lados, sin pérdidas
El sistema SHALL llevar la zona `personal` entre la mini y el servidor en los dos sentidos.

#### Scenario: Cambio en la nube
- **WHEN** un agente de la nube edita una nota y la mini está conectada
- **THEN** el cambio aparece en Obsidian en menos de un minuto

#### Scenario: Los dos cambiaron el mismo renglón
- **WHEN** los cambios no se pueden juntar
- **THEN** quedan las dos versiones, con nombre claro, y el dueño recibe un aviso

### Requirement: Zonas separadas
El sistema SHALL tratar como `clientes` toda carpeta sin clasificar, y SHALL impedir que esa zona llegue al servidor.

#### Scenario: Proyecto nuevo
- **WHEN** aparece una carpeta de proyecto que nadie clasificó
- **THEN** no se copia al servidor y Hermes pregunta a qué zona pertenece
