## ADDED Requirements

### Requirement: Cambiar código con los computadores apagados
El sistema SHALL completar un cambio sobre un repo de GitHub sin que ningún computador del dueño esté prendido.

#### Scenario: Pedido desde el teléfono
- **WHEN** los computadores están apagados y el dueño pide un cambio desde el teléfono
- **THEN** una tarea en la nube clona el repo, corre sus pruebas y entrega una rama con el resumen

#### Scenario: Aislamiento
- **WHEN** una tarea intenta leer las llaves de Hermes, la base o subir a la rama principal
- **THEN** no puede

### Requirement: Manos opcionales
El sistema SHALL decir cuándo una orden necesita un computador apagado y SHALL dejarla en espera.

#### Scenario: Luces con la Mac apagada
- **WHEN** se pide algo del cuarto y la Mac no está conectada
- **THEN** se avisa que falta la Mac y no se informa como hecho
