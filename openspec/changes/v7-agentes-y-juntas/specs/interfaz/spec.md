# Capacidad: interfaz

## ADDED Requirements

### Requirement: Agentes primero
La interfaz DEBE (MUST) abrir en la lista de agentes con la última conversación, y mostrar cuántas cosas esperan una decisión del dueño.

#### Scenario: Llegar a una vista antigua
- **WHEN** el dueño busca una vista que ya no está en la barra
- **THEN** la encuentra en ⌘K con la misma ruta de antes

#### Scenario: Volver atrás
- **WHEN** el dueño activa «Interfaz anterior»
- **THEN** recupera la barra completa sin perder datos

### Requirement: Empezar una junta sin elegir proyecto
La interfaz DEBE (MUST) iniciar una junta con una acción, proponiendo el frente por el calendario o por la conversación abierta.

#### Scenario: Frente equivocado
- **WHEN** el dueño corrige el frente durante la junta
- **THEN** la grabación sigue y el acta llega al frente correcto

#### Scenario: Sin calendario
- **WHEN** el calendario no responde
- **THEN** la junta empieza igual y se avisa que el calendario falló

### Requirement: Una ayuda a la vez
La junta en vivo DEBE (MUST) mostrar una sola ayuda destacada, dando prioridad a preguntas dirigidas al dueño.

#### Scenario: Llegan varias
- **WHEN** se generan tres ayudas seguidas
- **THEN** se destaca la de mayor prioridad y las otras quedan en el historial

### Requirement: Todas las juntas en un lugar
La vista Juntas DEBE (MUST) listar las de todos los frentes por día, con el estado real de lo que salió de cada una.

#### Scenario: Specs pendientes
- **WHEN** una junta dejó specs sin aprobar
- **THEN** su fila muestra cuántas y lleva a revisarlas
