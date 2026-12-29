## ADDED Requirements

### Requirement: Seguir sin Claude
El sistema SHALL pasar al siguiente modelo disponible cuando Claude agote su cupo o no responda, y SHALL mostrar cuál respondió.

#### Scenario: Cupo agotado en un chat
- **WHEN** Claude rechaza por límite de uso
- **THEN** responde el siguiente nivel y la conversación indica el modelo

#### Scenario: Tope de gasto
- **WHEN** el gasto mensual por API llega al tope
- **THEN** no se hacen más llamadas pagadas y se usa el modelo de la máquina

#### Scenario: Tarea que el respaldo no debe hacer
- **WHEN** solo queda el modelo pequeño y se pide un cambio de código
- **THEN** la tarea queda en espera y se explica por qué
