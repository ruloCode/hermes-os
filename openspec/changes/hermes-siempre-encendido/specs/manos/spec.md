## ADDED Requirements

### Requirement: Acciones de la Mac
La Mac SHALL conectarse al servidor y ofrecer solo las acciones de una lista cerrada.

#### Scenario: Luces con la Mac prendida
- **WHEN** el dueño pide apagar la luz desde la calle
- **THEN** la Mac lo hace y el agente informa el resultado que ella devolvió

#### Scenario: Mac apagada
- **WHEN** la acción necesita la Mac y no está conectada
- **THEN** el agente lo dice y ofrece dejarla en espera, sin darla por hecha

#### Scenario: Orden vencida
- **WHEN** la Mac se conecta después del plazo de una orden
- **THEN** no la ejecuta y queda marcada como vencida

#### Scenario: Acción fuera de la lista
- **WHEN** el servidor pide algo que la Mac no ofrece
- **THEN** la Mac lo rechaza
