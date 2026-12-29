## ADDED Requirements

### Requirement: Un solo escritor
El sistema SHALL tener un único lugar a cargo de las conversaciones en cada momento.

#### Scenario: La Mac vuelve a prenderse
- **WHEN** la Mac arranca y la nube está a cargo
- **THEN** la Mac no atiende turnos por su cuenta y muestra la conversación de la nube

#### Scenario: Mensaje repetido por mala señal
- **WHEN** el teléfono reenvía un mensaje con el mismo identificador
- **THEN** se ejecuta una sola vez

### Requirement: Notas al día
El sistema SHALL sincronizar las notas permitidas y SHALL mostrar cuándo fue la última vez.

#### Scenario: La misma nota cambió en los dos lados
- **WHEN** hay un choque
- **THEN** se conservan las dos versiones y el dueño recibe un aviso

#### Scenario: Carpeta no permitida
- **WHEN** una nota está fuera de la lista
- **THEN** no sale de la Mac

### Requirement: Decir el límite del plan
El sistema SHALL distinguir el cupo agotado de una falla.

#### Scenario: Cupo agotado
- **WHEN** Claude rechaza un turno por límite de uso
- **THEN** el mensaje queda en cola y se muestra la hora en que vuelve el cupo, si Claude la informa
