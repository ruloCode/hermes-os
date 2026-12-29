## ADDED Requirements

### Requirement: Cifrado antes de salir
El sistema SHALL cifrar toda copia antes de que salga del equipo, y la llave SHALL existir también fuera de línea.

#### Scenario: Se pierden la mini y Azure
- **WHEN** solo quedan el disco externo y la llave fuera de línea
- **THEN** se recuperan notas, conversaciones y base

### Requirement: Solo cuenta lo que se restauró
El sistema SHALL restaurar una copia completa cada mes en un lugar vacío y compararla con lo registrado al crearla.

#### Scenario: Copia dañada
- **WHEN** la restauración falla o los conteos no coinciden
- **THEN** el dueño recibe un aviso ese día y el estado deja de decir «al día»

### Requirement: Copia fuera de Azure
El sistema SHALL mantener una copia completa que no dependa de la suscripción de Azure.

#### Scenario: Termina la prueba gratis
- **WHEN** Azure deshabilita la suscripción
- **THEN** la mini tiene todos los datos y Hermes sigue desde allí

### Requirement: Aviso por silencio
El sistema SHALL avisar cuando una copia esperada no llega, aunque el proceso que la hace esté caído.

#### Scenario: El servidor está apagado
- **WHEN** pasan 36 horas sin una copia verificada
- **THEN** la mini avisa al dueño

#### Scenario: Datos prohibidos
- **WHEN** se arma una copia
- **THEN** no incluye datos de pacientes, y si detecta esas carpetas se detiene y avisa
