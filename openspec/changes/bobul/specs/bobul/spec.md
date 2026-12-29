# Bobul

## ADDED Requirements

### Requirement: Todo queda en la Mac
#### Scenario: Conversación sin internet
- CUANDO la Mac no tiene internet y un niño habla
- ENTONCES Bobul oye, piensa y contesta igual, y ningún audio queda guardado

### Requirement: La boca sigue los sonidos
#### Scenario: Labios que se juntan
- CUANDO Bobul dice «mamá»
- ENTONCES los labios se cierran en cada m, con un desfase de 40 ms o menos frente al audio

#### Scenario: Interrupción
- CUANDO el niño toca el botón mientras Bobul habla
- ENTONCES la voz para y la boca vuelve al reposo sin saltos

### Requirement: Responde rápido
#### Scenario: Pregunta libre
- CUANDO el niño termina de hablar
- ENTONCES la cara reacciona en menos de 150 ms y la voz empieza en 2 s o menos en la mayoría de los turnos

### Requirement: El código califica
#### Scenario: Respuesta equivocada
- CUANDO el niño falla un reto
- ENTONCES recibe una pista y otro intento, sin puntaje negativo ni comparación con el otro niño

### Requirement: Temas delicados
#### Scenario: Señal de peligro
- CUANDO un niño dice que alguien le hace daño
- ENTONCES Bobul usa la respuesta escrita, lo manda a un adulto de confianza y deja un aviso al adulto

### Requirement: El adulto manda
#### Scenario: Borrar
- CUANDO el adulto borra un perfil
- ENTONCES desaparecen sus datos, avances y conversaciones del disco
