# Capacidad: frentes

## ADDED Requirements

### Requirement: Un agente por frente
Hermes DEBE (MUST) ofrecer un agente por frente configurado, con una sola conversación continua y acceso solo a los proyectos y repos de ese frente.

#### Scenario: Abrir un frente
- **WHEN** el dueño abre un frente
- **THEN** ve su conversación completa, incluidas las juntas y specs de sus proyectos

#### Scenario: Proyecto sin frente
- **WHEN** una junta es de un proyecto que no está en ningún frente
- **THEN** llega a la conversación general de Hermes y ahí se puede asignar

#### Scenario: Aislamiento entre clientes
- **WHEN** el agente de un frente intenta leer un repo o un acta de otro
- **THEN** la lectura se niega

### Requirement: Identidad del dueño por frente
Hermes DEBE (MUST) reconocer al dueño con los alias del frente de la junta y respetar los nombres marcados como otra persona.

#### Scenario: Alias local
- **WHEN** el acta asigna un compromiso al alias que el dueño tiene en ese frente
- **THEN** el compromiso cuenta como suyo

#### Scenario: Alias que allí es otra persona
- **WHEN** un alias global está marcado como otra persona en ese frente
- **THEN** sus compromisos no se atribuyen al dueño
