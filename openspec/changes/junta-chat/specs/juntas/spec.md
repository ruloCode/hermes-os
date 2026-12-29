# Juntas

## ADDED Requirements

### Requirement: Preguntar durante la junta
El dueño SHALL poder escribir una pregunta durante una junta en vivo y recibir la respuesta mientras se escribe, sin detener la transcripción ni las ayudas.

#### Scenario: pregunta sobre lo hablado
- CUANDO pregunta por algo que se dijo
- ENTONCES la respuesta usa todo lo transcrito hasta ese momento
- Y cada dato que salió de la junta lleva su minuto

#### Scenario: pregunta sobre el proyecto
- CUANDO la respuesta no está en la junta y sí en el proyecto
- ENTONCES contesta con eso y dice de dónde lo sacó

#### Scenario: no se sabe
- CUANDO no está en ninguna parte
- ENTONCES lo dice, sin inventar

#### Scenario: segunda pregunta mientras contesta
- CUANDO llega otra pregunta
- ENTONCES espera su turno y ninguna respuesta se corta
- Y con 3 esperando, la cuarta se rechaza con un motivo y el texto no se pierde

#### Scenario: se cae la conexión
- CUANDO la ventana se reconecta o se recarga
- ENTONCES el chat vuelve completo, también la respuesta a medias

### Requirement: Ir al momento
Tocar un minuto SHALL llevar la transcripción a esa línea y resaltarla.

#### Scenario: minuto que no existe
- CUANDO el minuto no corresponde a nada transcrito
- ENTONCES se ve como texto, no como botón

### Requirement: Las ayudas no se pierden
Preguntar SHALL NOT esconder una ayuda nueva.

#### Scenario: ayuda con el chat abierto
- CUANDO solo cabe un panel, está abierto el chat y llega una ayuda
- ENTONCES se lee arriba del chat, y tocarla abre las ayudas

### Requirement: Copiar hasta ahora
El dueño SHALL poder copiar la transcripción en cualquier momento, completa o de los últimos 5 o 15 minutos.

#### Scenario: junta en curso
- CUANDO copia
- ENTONCES el portapapeles tiene título, proyecto, fecha y cada turno con hora y nombre
- Y la junta sigue

#### Scenario: el acta falla
- CUANDO la junta termina con error
- ENTONCES la transcripción se puede copiar desde esa misma pantalla

### Requirement: El chat sigue en el acta
La conversación SHALL quedar junto al acta y poder continuar. No SHALL aparecer en el acta ni en su descarga.

#### Scenario: junta recién terminada
- CUANDO se abre el acta
- ENTONCES están las preguntas hechas en vivo y se puede seguir

#### Scenario: junta vieja
- CUANDO se abre un acta que nunca tuvo chat
- ENTONCES se puede preguntar igual
