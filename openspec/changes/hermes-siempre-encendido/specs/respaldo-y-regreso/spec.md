## ADDED Requirements

### Requirement: Copia fuera de la nube
El sistema SHALL dejar cada día una copia cifrada de conversaciones y notas fuera del servidor, y SHALL avisar si pasan dos días sin ella.

#### Scenario: Restaurar
- **WHEN** se restaura la última copia en una carpeta vacía
- **THEN** coinciden la cantidad de conversaciones y mensajes registrada en la copia

### Requirement: Regresar a la Mac
El sistema SHALL poder devolver el mando a la Mac con una orden, sin perder ni duplicar mensajes.

#### Scenario: Regreso ordenado
- **WHEN** el dueño lo pide con los dos lados conectados
- **THEN** la nube deja de aceptar turnos, entrega lo pendiente y la Mac queda a cargo

#### Scenario: La nube desaparece
- **WHEN** la nube no responde y el dueño decide usar la Mac
- **THEN** la Mac parte de la última copia y dice de qué hora es

### Requirement: Fin de la prueba gratis
El sistema SHALL avisar 7 días antes de la fecha límite configurada.

#### Scenario: Se acerca la fecha
- **WHEN** faltan 7 días
- **THEN** el dueño recibe las opciones: pagar, mudar o regresar a la Mac
