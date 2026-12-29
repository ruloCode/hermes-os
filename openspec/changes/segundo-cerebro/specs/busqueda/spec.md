## ADDED Requirements

### Requirement: El índice lee la verdad
El sistema SHALL construir el índice desde los archivos y la base propia, y SHALL poder borrarlo y rehacerlo sin perder datos.

#### Scenario: Nota nueva
- **WHEN** se guarda o cambia una nota
- **THEN** se puede encontrar en menos de un minuto

#### Scenario: Una fuente falla
- **WHEN** una fuente lleva más de una hora con error
- **THEN** Hermes lo dice en el estado y en la respuesta que dependía de ella

### Requirement: Gana el dato vigente
El sistema SHALL guardar desde cuándo vale un hecho y cuál lo reemplazó, y SHALL entregar al modelo el vigente con su fecha.

#### Scenario: El precio cambió
- **WHEN** hay dos precios de fechas distintas para lo mismo
- **THEN** la respuesta usa el vigente y solo menciona el anterior si se pregunta por la historia

### Requirement: Respuestas con fuente
El sistema SHALL citar la nota, junta o conversación de donde sale un dato personal, y SHALL decir cuando no lo encontró.

#### Scenario: No está
- **WHEN** ninguna fuente contiene la respuesta
- **THEN** Hermes dice que no lo tiene anotado, sin completar con suposiciones

### Requirement: Calidad medida
El sistema SHALL medir los aciertos con el conjunto de preguntas del dueño antes de cambiar la búsqueda o el contexto.

#### Scenario: El cambio empeora
- **WHEN** los aciertos entre los 5 primeros bajan más de 2 puntos
- **THEN** el cambio no se despliega
