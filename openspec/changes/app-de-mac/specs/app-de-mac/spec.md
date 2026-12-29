## ADDED Requirements

### Requirement: Un solo centro
La app SHALL conectarse únicamente a un agente que se declare centro y MUST rechazar direcciones fuera de redes privadas o Tailscale.

#### Scenario: Hay una réplica en la misma Mac
- **WHEN** el agente local responde con el centro apagado
- **THEN** la app lo ignora y busca el centro guardado, o pide su dirección

### Requirement: Cambio de red sin recargar
La app SHALL conservar la misma dirección de página al cambiar de ruta hacia el centro.

#### Scenario: Sales de casa
- **WHEN** la ruta local deja de responder y existe una por Tailscale
- **THEN** la app pasa a ella sin recargar la página

### Requirement: Sonido de la llamada
La app SHALL transcribir lo que suena en la Mac donde está abierta, sin pedir que se comparta una pestaña.

#### Scenario: Falta el permiso de macOS
- **WHEN** macOS entrega una pista de audio muerta
- **THEN** la junta sigue con el micrófono y dice qué permiso falta
