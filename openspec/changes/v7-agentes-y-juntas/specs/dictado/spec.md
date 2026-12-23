# Capacidad: dictado

## ADDED Requirements

### Requirement: Dictar es una acción principal
Toda conversación y toda revisión de spec DEBE (MUST) ofrecer un botón «Dictar» visible y el mismo atajo de teclado.

#### Scenario: Empezar y terminar
- **WHEN** el dueño usa el atajo con Hermes en primer plano
- **THEN** empieza a escuchar, y al usarlo otra vez el texto queda listo para revisar

#### Scenario: Ver a qué se responde
- **WHEN** el dueño está dictando
- **THEN** el último mensaje del agente sigue a la vista

### Requirement: Una pausa no corta el dictado
El dictado DEBE (MUST) seguir hasta que el dueño termine, pause o cancele; el silencio NO DEBE (MUST NOT) cerrarlo.

#### Scenario: Pensar en silencio
- **WHEN** el dueño calla 30 segundos y sigue hablando
- **THEN** lo anterior y lo nuevo quedan en el mismo dictado

### Requirement: No se pierde lo dicho
Hermes DEBE (MUST) guardar el audio en el equipo hasta que el mensaje se envíe o se cancele.

#### Scenario: Falla el reconocimiento
- **WHEN** el motor o la red fallan a mitad de un dictado
- **THEN** la grabación sigue y el texto se obtiene después desde el audio

#### Scenario: Recargar la página
- **WHEN** la página se recarga con un dictado sin enviar
- **THEN** se puede recuperar

### Requirement: Vocabulario del frente
El dictado DEBE (MUST) corregir nombres y términos con el vocabulario del frente abierto, y mostrar cada corrección.

#### Scenario: Término mal oído
- **WHEN** se reconoce mal un nombre del vocabulario
- **THEN** se corrige, se marca y se puede devolver

#### Scenario: Corrección devuelta
- **WHEN** el dueño devuelve una corrección
- **THEN** esa sustitución no se repite en ese frente

### Requirement: Ordenar sin cambiar el sentido
Hermes DEBE (MUST) quitar muletillas y ordenar el texto sin agregar pedidos, conservar lo dicho literal y dejar editar antes de enviar.

#### Scenario: Ver el original
- **WHEN** el dueño pide ver lo que dijo tal cual
- **THEN** aparece el texto literal y puede enviar ese

#### Scenario: Nada se envía solo
- **WHEN** termina un dictado
- **THEN** no se envía hasta que el dueño lo confirme
