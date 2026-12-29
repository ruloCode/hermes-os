# Bobul: un amigo 3D que enseña jugando

Estado: propuesto (24-dic-2026). Sin código de producto; solo se probaron los riesgos.

## Por qué

El dueño quiere que dos niños de 6 y 7 años aprendan desde cero con un personaje que los conozca, les
haga preguntas, responda rápido lo que se les ocurra y tenga una cara 3D cuya boca siga lo que dice.

## Qué cambia

- App nueva `apps/bobul`, en proceso y puerto propios. Se abre con `pnpm bobul` y al cerrarla libera la memoria.
- Oír, pensar y hablar ocurre en la Mac. Ninguna voz ni dato de los niños sale de ella.
- Bobul: personaje 3D original, de fieltro, con labios sincronizados por sonido, mirada y emociones.
- Un perfil por niño: qué le gusta, qué ya domina y qué toca repasar.
- Una ruta de lectura y matemáticas desde cero, en retos cortos con respuesta comprobada por código.
- Una página para el adulto: avances, preguntas que hicieron, avisos y borrar todo.

## Qué no

- **No usa ElevenLabs.** Su política prohíbe experiencias dirigidas a menores de 18 sin aprobación
  escrita (https://elevenlabs.io/use-policy) y su política de privacidad prohíbe enviar voz de menores
  (https://elevenlabs.io/privacy-policy).
- No tiene acceso a Hermes: ni memoria, ni finanzas, ni herramientas, ni navegación web.
- No guarda audio. No reemplaza al colegio ni a un adulto cerca.
