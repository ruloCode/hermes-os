## ADDED Requirements

### Requirement: Uso con datos reales
La sección Uso MUST mostrar solo cifras medidas y decir de qué son.

#### Scenario: El plan no responde
- **WHEN** la consulta del uso del plan falla
- **THEN** la sección lo dice y sigue mostrando el gasto registrado por Hermes

### Requirement: Estado honesto de un conector
Un conector MUST aparecer como conectado solo si su última prueba funcionó.

#### Scenario: Permiso vencido
- **WHEN** el servicio rechaza el permiso
- **THEN** el conector pasa a «Necesita algo de ti» y Hermes deja de reintentar hasta que se reconecte

### Requirement: Acceso por agente
El servidor MUST negar a un agente las tools de un conector que tiene apagado.

#### Scenario: Conector apagado para un cliente
- **WHEN** ese agente intenta usarlo
- **THEN** la tool no existe en su sesión

### Requirement: Un proyecto, un agente
Crear o editar un agente MUST dejar cada proyecto en un solo agente.

#### Scenario: El proyecto ya tiene agente
- **WHEN** se elige un proyecto de otro agente
- **THEN** se avisa de dónde sale antes de guardar
