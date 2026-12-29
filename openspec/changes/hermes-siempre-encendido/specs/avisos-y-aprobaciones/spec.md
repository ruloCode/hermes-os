## ADDED Requirements

### Requirement: Pedir permiso en el teléfono
El sistema SHALL pedir aprobación antes de enviar, publicar, pagar, borrar o desplegar, mostrando exactamente qué hará.

#### Scenario: Sin respuesta
- **WHEN** nadie responde dentro del plazo
- **THEN** no se hace y queda como pendiente vencido

#### Scenario: Aprobación tardía
- **WHEN** se aprueba algo que ya venció o se canceló
- **THEN** no se ejecuta

### Requirement: Cambios de código como rama
El sistema SHALL entregar los cambios en una rama propia y SHALL avisar con el resumen y las pruebas.

#### Scenario: Tarea terminada
- **WHEN** una tarea cambia archivos y termina bien
- **THEN** llega un aviso con la rama y lo que se probó o no

#### Scenario: Intento sobre main
- **WHEN** algo intenta subir a la rama principal con la llave de Hermes
- **THEN** GitHub lo rechaza

### Requirement: Avisos sin ruido
El sistema SHALL avisar solo cuando algo terminó, falló o espera una decisión.

#### Scenario: Pasos intermedios
- **WHEN** una tarea avanza
- **THEN** el avance se ve al abrir la app y no genera avisos
