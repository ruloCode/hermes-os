## ADDED Requirements

### Requirement: Gasto explicado
El sistema SHALL registrar por turno cuántos tokens vienen de lo fijo, el historial, la memoria y las herramientas.

#### Scenario: Un mensaje salió caro
- **WHEN** el dueño abre el gasto de un turno
- **THEN** ve qué parte lo causó, con cifras medidas

### Requirement: Retomar sin recargar todo
El sistema SHALL retomar una conversación fría y grande desde un resumen, y SHALL conservar y poder buscar la original.

#### Scenario: Conversación de ayer
- **WHEN** el dueño vuelve a una conversación de más de 60.000 tokens cuya caché venció
- **THEN** el modelo recibe decisiones, pendientes, referencias y los últimos mensajes

#### Scenario: Falta un detalle
- **WHEN** el dueño pregunta por algo que el resumen no trae
- **THEN** Hermes lo busca en la conversación original antes de responder

### Requirement: Contexto con tope
El sistema SHALL limitar la memoria por turno a 6 fragmentos y 3.000 tokens, y los resultados largos SHALL quedar en un archivo.

#### Scenario: Resultado enorme
- **WHEN** una herramienta devuelve más del tope
- **THEN** el modelo recibe el comienzo, el tamaño total y cómo leer el resto

### Requirement: Preguntar antes de un turno muy caro
El sistema SHALL preguntar antes de cargar más de 200.000 tokens en un turno pedido por el dueño.

#### Scenario: Conversación gigante
- **WHEN** el próximo mensaje cargaría más de ese tope
- **THEN** el dueño elige entre resumir o seguir igual

#### Scenario: Tarea programada
- **WHEN** ocurre en una tarea sin nadie que responda
- **THEN** se resume y se deja constancia
