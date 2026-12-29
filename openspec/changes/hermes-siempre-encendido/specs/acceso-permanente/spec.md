## ADDED Requirements

### Requirement: Conversar sin la casa
El sistema SHALL permitir conversar con los agentes de la nube desde el teléfono sin que haya ningún computador prendido.

#### Scenario: Fuera de casa con la Mac apagada
- **WHEN** la Mac está apagada y el dueño escribe desde datos móviles
- **THEN** el agente responde usando la conversación anterior y las notas

#### Scenario: Supabase no responde
- **WHEN** Supabase está bloqueado o caído
- **THEN** el teléfono entra y conversa igual

### Requirement: Aparatos vinculados
El sistema SHALL aceptar solo aparatos vinculados con un código de un solo uso, y SHALL permitir quitarlos.

#### Scenario: Teléfono perdido
- **WHEN** el dueño quita un aparato
- **THEN** su siguiente petición se rechaza y su conexión abierta se cierra

#### Scenario: Código usado o vencido
- **WHEN** se intenta vincular con un código ya usado o de más de 10 minutos
- **THEN** se rechaza

### Requirement: Volver solo
El servidor SHALL volver a atender después de un reinicio sin que nadie escriba una clave.

#### Scenario: Reinicio con mensajes en cola
- **WHEN** el servidor se reinicia mientras hay mensajes esperando
- **THEN** los conserva y dice cuál turno se interrumpió, sin repetirlo por su cuenta
