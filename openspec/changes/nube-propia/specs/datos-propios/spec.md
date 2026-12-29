## ADDED Requirements

### Requirement: Migración comprobada
El sistema SHALL comparar cantidad de filas y sumas de control por tabla antes de cambiar de base.

#### Scenario: No cuadra
- **WHEN** una tabla difiere entre origen y destino
- **THEN** no se hace el cambio y se informa la tabla

### Requirement: Respaldos que se prueban
El sistema SHALL guardar una copia diaria cifrada fuera del servidor y SHALL restaurarla cada mes en una base temporal.

#### Scenario: Restauración fallida
- **WHEN** la copia no se puede restaurar
- **THEN** el dueño recibe un aviso
