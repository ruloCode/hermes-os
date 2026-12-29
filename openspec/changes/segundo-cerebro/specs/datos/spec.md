## ADDED Requirements

### Requirement: Base propia y portátil
El sistema SHALL guardar los datos estructurados en un PostgreSQL propio que corra igual en Azure, en la mini o en otro proveedor.

#### Scenario: Se muda de casa
- **WHEN** se levanta el mismo conjunto de contenedores en otro equipo y se restaura la copia
- **THEN** el agente trabaja cambiando solo la dirección de la base

### Requirement: Un solo escritor
El sistema SHALL tener una sola base principal, y promover la réplica SHALL requerir una orden del dueño.

#### Scenario: Azure no responde
- **WHEN** la principal lleva 5 minutos sin responder
- **THEN** Hermes avisa, sigue leyendo de la réplica y espera la orden para promoverla

#### Scenario: La principal vieja vuelve
- **WHEN** el servidor regresa después de promover la mini
- **THEN** no acepta escrituras hasta convertirse en réplica

### Requirement: Lo que no se pudo escribir espera
El sistema SHALL guardar en una cola en disco las escrituras que la base no recibió y aplicarlas una sola vez al volver.

#### Scenario: Gasto registrado sin base
- **WHEN** el dueño registra un gasto con la base caída
- **THEN** ve que está pendiente y, al volver la base, aparece una sola vez

### Requirement: Salida de Supabase verificada
El sistema SHALL comparar cantidad y suma de verificación por tabla antes del corte, y SHALL dejar Supabase intacto 30 días.

#### Scenario: Una tabla no coincide
- **WHEN** la comparación encuentra una diferencia
- **THEN** el corte se detiene y se informa la tabla y la diferencia
