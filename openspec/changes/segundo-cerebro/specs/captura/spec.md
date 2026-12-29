## ADDED Requirements

### Requirement: Guardar antes de procesar
El sistema SHALL escribir en disco el texto literal de una captura antes de llamar a un modelo o a un servicio externo.

#### Scenario: Sin modelo ni base de datos
- **WHEN** el dueño anota algo y no responden el modelo, internet ni la base
- **THEN** la nota queda en `00 Inbox` con su fecha y se puede leer en Obsidian

#### Scenario: El agente se cae a mitad de camino
- **WHEN** el proceso termina antes de confirmar y el teléfono reintenta con el mismo id
- **THEN** existe una sola nota, con el texto completo

### Requirement: Recibo honesto
El sistema SHALL mostrar «con copia» solo cuando la nota existe en dos equipos, y el teléfono SHALL conservar la suya hasta entonces.

#### Scenario: Solo hay un equipo disponible
- **WHEN** la nota llegó a la mini y el servidor no responde
- **THEN** el teléfono muestra «guardada», conserva su copia y la confirma al recuperarse la conexión

#### Scenario: Nota de cliente
- **WHEN** la nota pertenece a la zona `clientes`
- **THEN** la segunda copia se busca en el disco externo y nunca en la nube

### Requirement: Las notas no vencen
El sistema SHALL conservar el texto de toda captura hasta que el dueño la borre.

#### Scenario: Una nota de hace un año
- **WHEN** el dueño busca algo que anotó hace doce meses
- **THEN** la encuentra con su fecha y su texto original
