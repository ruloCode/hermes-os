## ADDED Requirements

### Requirement: La respuesta no depende de la ventana
El agente SHALL terminar y guardar una respuesta aunque se cierre la ventana que la pidió, y toda ventana abierta SHALL mostrar el mismo avance.

#### Scenario: Se recarga a mitad de una respuesta
- **WHEN** el dueño recarga mientras el agente responde
- **THEN** la ventana retoma el avance con lo ya dicho y sigue en vivo

### Requirement: Cola de mensajes
Un mensaje enviado mientras el agente responde SHALL quedar en cola y ejecutarse en orden al terminar el anterior. La cola SHALL admitir hasta 20 mensajes y cada uno MUST poder corregirse, quitarse o adelantarse.

#### Scenario: Dos mensajes en cola
- **WHEN** el dueño envía dos mensajes mientras corre otro
- **THEN** se responden en el orden en que los envió, sin mezclarse

#### Scenario: El dueño detiene la respuesta
- **WHEN** detiene con mensajes en cola
- **THEN** lo dicho se conserva, la cola queda en pausa y hay un botón para seguir

#### Scenario: Hermes se reinicia
- **WHEN** el agente se reinicia con un mensaje en curso o en cola
- **THEN** esos mensajes vuelven en pausa y ninguno se ejecuta solo

### Requirement: Sin duplicados
El agente MUST ignorar un mensaje cuyo identificador ya recibió.

#### Scenario: La red repite el envío
- **WHEN** llega dos veces el mismo identificador
- **THEN** se ejecuta una sola vez

### Requirement: Razonamiento a la vista
El chat SHALL mostrar en vivo el resumen del razonamiento y los pasos en el orden en que ocurren, plegarlos al empezar la respuesta y conservarlos con el mensaje.

#### Scenario: Leerlo después
- **WHEN** el dueño abre el razonamiento de una respuesta reciente
- **THEN** ve lo mismo que se vio en vivo

#### Scenario: El modelo no pensó
- **WHEN** no hubo razonamiento ni pasos
- **THEN** no se dibuja nada

### Requirement: Acciones de un buen chat
El chat SHALL permitir copiar un mensaje o un bloque de código, corregir y reenviar una pregunta, ver y descargar una imagen, y volver al final. Los borradores SHALL sobrevivir a una recarga.

#### Scenario: Leer arriba mientras responde
- **WHEN** el dueño sube a leer y llega texto nuevo
- **THEN** la vista no se mueve y aparece un botón para volver al final

### Requirement: Imágenes en la conversación
El chat SHALL mostrar cada imagen creada dentro de la conversación, guardarle el lugar con su forma mientras se hace, y permitir ampliarla, descargarla y pedir cambios sobre ella. MUST NOT mostrar un porcentaje de avance que el servicio no informa.

#### Scenario: Mientras se crea
- **WHEN** el agente empieza a crear una imagen
- **THEN** aparece un recuadro con su formato y el tiempo que lleva

#### Scenario: Editar desde la vista grande
- **WHEN** el dueño amplía una imagen y describe un cambio
- **THEN** el cambio se pide sobre esa imagen y el resultado llega a la misma conversación

### Requirement: Videos y archivos de la Mac en la conversación
Un agente SHALL poder mostrar en la conversación una imagen o un video que ya existe en la Mac, solo de las carpetas que ya puede leer. Los videos MUST NOT arrancar solos y SHALL poder adelantarse sin bajarse enteros. Las imágenes SHALL ocupar su lugar antes de cargar.

#### Scenario: «¿Dónde está el video?»
- **WHEN** el dueño pregunta por un video que está en la Mac
- **THEN** el agente lo muestra con reproductor en la conversación, no solo su ruta

#### Scenario: Archivo de otro agente
- **WHEN** el agente intenta mostrar un archivo fuera de sus carpetas
- **THEN** no se muestra y se explica por qué

#### Scenario: Formato que el navegador no reproduce
- **WHEN** el video no se puede reproducir
- **THEN** se dice y se ofrece descargarlo

### Requirement: Versión al día
Una ventana abierta SHALL avisar cuando hay una versión nueva y MUST NOT recargarse sola durante una junta, una clase, un dictado o una llamada de voz.

#### Scenario: Se publica con la ventana abierta
- **WHEN** cambia la versión publicada y la ventana está a la vista
- **THEN** aparece «Hay una versión nueva» con un botón para actualizar
