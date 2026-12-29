# Diseño

> Actualizado 24-dic-2026: la cara es **2D** (SVG), no three.js. Tras el primer toque Bobul vuelve a escuchar solo al
> terminar de hablar (se ve en pantalla). El modelo ya no hace preguntas. Lo vigente: `docs/contexto/bobul.md`.

## 1. Lo que ya se midió (M4, 16 GB, 24-dic-2026)

| Paso | Pieza | Resultado |
|---|---|---|
| Oír | whisper large-v3-turbo q5 | ~1,0 s por frase |
| Pensar | Qwen3.5-4B Q4, hasta la 1.ª frase | 0,4-0,7 s (1,8 s la primera vez) |
| Hablar | Piper `es_MX-claude-high` | ~0,1 s por frase |
| Labios | duración de cada sonido, de Piper | suma igual al audio en 5 de 5 frases |
| Memoria | whisper + modelo | ~3,9 GB; quedó 28 % libre |

Suma: ~1,7 s después de detectar que el niño terminó. Se probó con voz sintética: **falta medirlo con
voces de niños**, que es el riesgo mayor. Whisper oyó «Tola» por «Hola» y «mina» por «mima».

El modelo pequeño también falló en contenido: «los rayos se juegan en el aire y salen azules», y tras
decir que un enchufe es peligroso preguntó qué cosas sí se pueden meter. De ahí salen la sección 4 y la 5.

## 2. Piezas

```
micrófono → [silencio] → whisper → director → modelo local → Piper → audio + sonidos
                                      │                                  │
                              retos y perfil (código)              cara 3D (three.js)
```

- El **director** es código: decide si toca reto, pregunta libre, ayuda o tema delicado. El modelo solo
  conversa y explica; no califica ni elige qué enseñar.
- Cada frase se manda en cuanto está lista. Mientras piensa, la cara reacciona en menos de 150 ms
  (mira arriba, «mmm»): el niño nunca ve una cara congelada.
- Escucha solo tras tocar el botón, y cierra tras ~1,2 s de silencio: a esa edad hacen pausas largas.
- Servidores en `127.0.0.1`. Datos en `~/.hermes-os/bobul/`.

## 3. La cara

**Personaje.** Títere original: cabeza redonda de fieltro, boca grande que abre con la mandíbula, ojos
grandes, cejas, mechón y dos manos. No copia a ningún personaje existente. Geometría en three.js (ya está
en el repo), sin modelo externo. Material con brillo de tela y pelusa corta; luz cálida de tres puntos.

**Boca: cuatro controles**, no dibujos intercambiables: apertura, ancho, redondez y labios juntos.

| Sonidos | Forma |
|---|---|
| a | abierta, ancho medio |
| e | media, ancha |
| i, y | casi cerrada, muy ancha |
| o | media, redonda |
| u, w | pequeña, muy redonda |
| p, b, m | labios juntos, siempre llegan a cerrarse |
| f | labio inferior contra los dientes |
| t, d, n, l, r, s, k, g, j, ch | apertura leve; heredan la forma de la vocal vecina; lengua visible en l, n, d |
| silencio | reposo, sonrisa leve |

**Por qué se verá fluida.** Los sonidos medidos duran 23-116 ms; saltar de forma en forma tiembla. Se
calcula una curva por control:

1. Cada sonido empieza a formarse ~60 ms antes y se funde con el siguiente.
2. Las vocales mandan; las consonantes de lengua solo las matizan.
3. p, b y m tienen prioridad: si no cierran, el ojo lo nota.
4. La vocal acentuada (Piper la marca) abre ~20 % más y mueve cejas y cabeza.
5. El volumen real de la voz modula la apertura; nunca la decide.

**Reloj.** La posición sale del reloj del audio (`AudioContext`, descontando la latencia de salida), no de
un temporizador. La gente percibe sincronía con el audio entre ~20 ms antes y ~70 ms después de la imagen
(https://pmc.ncbi.nlm.nih.gov/articles/PMC4117430): la boca puede adelantarse un poco, jamás atrasarse.

**Vida.** Parpadeo irregular, respiración, mirada que sigue al niño al escuchar y a la tarjeta al
preguntar, y rebote en mechón y manos. Estados: esperando, escuchando, pensando, hablando, celebrando,
animando (tras un error, nunca triste ni decepcionado) y dormido.

**Meta:** 60 cuadros por segundo con el modelo cargado. Si baja de 45, se apaga la pelusa antes que la boca.

## 4. Cómo enseña

| Decisión | Evidencia |
|---|---|
| Juego con una meta y guía | Metaanálisis de 17 estudios: igual o mejor que la instrucción directa hasta los 8 años en lo medido (https://pmc.ncbi.nlm.nih.gov/articles/PMC9545698) |
| Conversar con preguntas y responder a lo que dice | Con niños de 3 a 6, un agente que dialoga mejoró la comprensión de cuentos de forma comparable a una persona (https://academic.oup.com/chidev/article/93/2/e149/8255019) |
| Recordar antes de volver a explicar, con respuesta correcta inmediata | Funciona en primaria (https://pmc.ncbi.nlm.nih.gov/articles/PMC4786565) |
| Sonidos unidos a letras, luego sílabas y palabras | Guía K-3 del IES (https://ies.ed.gov/ncee/WWC/PracticeGuide/21) |
| Elogiar esfuerzo y estrategia («probaste otra vez») | Asociado a mejor actitud ante retos cinco años después (https://pmc.ncbi.nlm.nih.gov/articles/PMC3655123) |

La evidencia respalda los métodos, no a Bobul: si a estos niños les sirve se verá en su progreso.

**Ruta.** Lectura: rimas → sonido inicial → vocales → m, p, s, l → sílabas → palabras → frases.
Matemáticas: contar → comparar → sumar hasta 10 → restar hasta 10 → decenas → problemas cortos.
Antes de cerrarla se contrasta con los Derechos Básicos de Aprendizaje de Colombia, aún sin revisar.

**Un reto.** Pregunta hablada, tres tarjetas grandes para tocar o contestar por voz → pista → pista con
dibujo → respuesta explicada y otro parecido más tarde. Cada habilidad avanza por cajas de repaso.
Los dos niños tienen rutas independientes; Bobul nunca los compara.

**Sesión.** ~10 min: saludo con algo que recuerda → repaso → algo nuevo → preguntas libres → despedida
con una misión lejos de la pantalla. Tope de 20 min.

**Conocerlos.** El adulto crea el perfil con nombre y edad. Bobul guarda gustos y logros, y los usa en
los ejemplos. No pregunta ni guarda apellido, dirección, colegio ni teléfono.

## 5. Seguridad

- Peligro, golpes, secretos, tocamientos o querer hacerse daño: respuesta escrita de antemano, sin pasar
  por el modelo y sin pregunta de seguimiento; manda a un adulto y deja aviso en la página del adulto.
- Muerte, sexo, violencia y religión: respuesta breve y amable que remite a la familia.
- Se presenta como un títere de computador; no dice que es humano ni pide que no se vayan.
- Preguntas frecuentes de niños: ~150 respuestas revisadas, que se usan antes que el modelo.
- Si no está seguro, dice «no sé, preguntémosle a un adulto».

## 6. Riesgos

| Riesgo | Salida |
|---|---|
| No entiende a los niños | medir primero; tarjetas para tocar en todos los retos |
| El modelo pequeño inventa | respuestas revisadas y retos por código; evaluación con 100 preguntas |
| Memoria con otras apps abiertas | aviso al arrancar; probar el modelo de 2B |
| La voz no convence a los niños | comparar voces locales en la primera fase |
| Piper es GPL y este repo MIT | corre como proceso aparte, sin copiar su código; revisar también la licencia de la voz |
