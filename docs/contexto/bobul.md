# Bobul (amigo que enseña a niños)

> Cuándo leerlo: `apps/bobul`, la cara con labios sincronizados, los retos o la voz local.

- **Qué es:** app aparte de Hermes para niños de 6-7 años. `pnpm bobul` (o `Bobul.command` en el escritorio) → http://localhost:8670. Ctrl+C la cierra y libera ~4 GB. Diseño en `openspec/changes/bobul/` y tablero «Bobul» en Matiz.
- **Todo es local, a propósito:** ElevenLabs prohíbe experiencias para menores y recibir su voz. No lee nada de Hermes. No guarda audio; un JSON por niño en `~/.hermes-os/bobul/ninos/`.
- **Motores** (`src/engines.ts`): whisper-server :8671 (large-v3-turbo) · llama-server :8672 (Qwen3.5-4B) · Piper (`src/voz.py`, venv en `~/.hermes-os/bobul/venv`). `BOBUL_HOME`, `BOBUL_PORT` y `BOBUL_NO_OPEN=1` sirven para ensayar sin tocar datos reales (enlazar `voz` y `venv` en la carpeta de ensayo).
- **El código manda, el modelo solo explica** (`src/director.ts`): orden = delicado (`safety.ts`) → reto → respuesta revisada (`answers.ts`) → modelo. Al modelo se le quitan preguntas, invitaciones y ofertas (`offers`): en la prueba le propuso al niño tocar fuego. No relajar ese filtro.
- **Retos** (`src/challenges.ts`): 10 habilidades, 3 opciones, 2 pistas. Tres aciertos seguidos al primer intento = dominada; repaso a 1, 3, 7, 15 y 30 días.
- **Labios** (`web/labios.ts` + `web/face.ts`): curvas desde la duración de cada sonido. La voz necesita el modelo adaptado `*.tiempos.onnx` (`python -m piper_tts.patch_voice_with_alignment`). **Piper reporta cada sonido 60 ms tarde**; `voz.py` lo corrige. Con otra voz hay que volver a medirlo (energía en vocales contra p/t/k).
- **Rapidez:** a los 0,45 s de silencio ya se transcribe; a los 0,95 s se da por terminado. Desde ahí, ~0,2 s con respuesta revisada y ~1 s con modelo.
- **Acento** (24-dic-2026): Piper no tiene voz colombiana y `es_MX-claude` suena gringa. Si la Mac tiene una voz de Apple `es-CO` (Carlos, Soledad o Ximena; Ajustes → Accesibilidad), habla esa (`src/apple.swift`, se compila sola) y se toma sin reiniciar. Apple no da tiempos por sonido: `voz.py` los pasa desde Piper con DTW (medido con Paulina: desfase 0 ms, ~0,1 s por frase). `BOBUL_VOICE=Carlos` elige; `BOBUL_ACCENT` cambia el país. Descartado: `mms-spa-finetuned-colombian` (acento real, pero confunde palabras).

## Solo con la voz (24-dic-2026: lo usan en la TV y no pueden tocar)
- El micrófono queda abierto toda la partida (`ears` en `web/app.ts`); solo deja de escuchar mientras Bobul habla. Con silencio ayuda dos veces (`event: quiet`) y luego espera callado.
- Se entra diciendo el nombre o «juntos» (`src/door.ts`, `/api/door`). Sin permiso de autoplay hace falta un primer toque.
- **Cada tarjeta tiene color fijo: roja, azul, verde.** Donde decir el nombre sería repetir la pregunta (`byColor`: sílabas, números), solo vale el color.
- **Eco:** con `?tv=1` se ignoran los primeros 500 ms, y `unecho` quita las últimas palabras de Bobul de lo oído. Por eso ninguna frase suya puede TERMINAR en algo que el niño deba decir («chao», «juntos»…): se borraría. Hay prueba.
- Una respuesta corta y clara (`sure`) no espera el silencio completo: ~1,1 s desde que el niño calla.
- **A la TV:** Chrome aparte con `--remote-debugging-port`, `--cast-mirroring-target-playout-delay=200` y CDP `Cast.startTabMirroring`. Hay que abrir antes View → Cast… o Chrome no busca televisores.

## Jugar juntos
- Los dos a la vez, sin turnos: responde cualquiera. Si se oyen varias opciones y una es la buena, vale; dos preguntas en una frase se contestan las dos.
- **Bobul no distingue voces** y hay un solo micrófono: si hablan exactamente encima, casi siempre entiende al que suena más fuerte.
- Por lo mismo, el avance es del equipo (`together`), no de cada niño, y los avisos y preguntas quedan en los dos con `shared: true`.

## El cuento de Navidad (24-dic-2026)
- «Rinrín y la estrella perdida»: seis escenas en verso con personajes de Rafael Pombo (dominio público; versos nuevos). Diseño en `openspec/changes/bobul-cuento/`.
- `src/story.ts` = versos, niveles, limpieza del invento (`idea`) y sus dibujos (`pics`). `director.ts` lleva la trama: escena → invento → dos retos → luz. El modelo no toca la trama; solo resume inventos de más de 12 palabras.
- El invento va en medio del verso y la rima ya está escrita. Al cambiar un verso, contar 6+6 sílabas.
- Guarda en `~/.hermes-os/bobul/cuentos/`: `<ids>.json` en curso (se retoma) y uno con fecha por cada cuento terminado.
- **Función** (`event: show`): lee el último cuento terminado, sin micrófono ni modelo. Termina en `curtain`, que deja la estrella en pantalla sin escuchar.
- Dibujos en `web/scenes.ts` (SVG) y música en `web/music.ts` (osciladores). La música se calla antes de abrir el micrófono.
- **TV:** cerrar el cuadro de Transmitir antes de `Cast.startTabMirroring`; con el cuadro abierto Chrome 159 se cae.
