# Chat 10x

## Por qué
El chat es donde el dueño pasa el día y todavía se siente frágil:
- La respuesta vive en la ventana: cerrarla o recargar la corta.
- Mientras el agente trabaja no se puede escribir lo siguiente.
- No se ve qué está pensando, y los pasos desaparecen al terminar.
- Una ventana abierta sigue en la versión vieja después de publicar.
- Faltan cosas básicas: copiar, corregir y reenviar, volver al final, guardar una imagen.

## Qué cambia
1. **La respuesta y la cola viven en el agente.** Cualquier ventana (Mac mini, MacBook, navegador) ve lo mismo y puede cerrarse.
2. **Cola.** Lo que se envía mientras responde espera su turno; se puede corregir, quitar o adelantar.
3. **Razonamiento a la vista.** El resumen de lo que piensa y cada paso, en orden y en vivo; al empezar la respuesta se pliega y queda guardado.
4. **Básicos de un buen chat.** Copiar, corregir y reenviar, botón para volver al final, imagen en grande con descarga, copiar código, borradores que sobreviven.
5. **Imágenes en el chat.** Se ven creándose, se amplían, se descargan y se editan sin salir de la conversación.
6. **Videos y archivos de la Mac.** El agente los muestra en el chat en vez de dar la ruta.
7. **Versión nueva.** La ventana avisa, y se actualiza sola si nadie la está mirando.

## Qué no cambia
- `POST /v1/chat/completions` sigue igual para el teléfono y la voz.
- Los permisos, el alcance de cada agente y la aprobación de cambios.

## Buenas prácticas adoptadas
- El razonamiento se abre mientras ocurre y se pliega al terminar (AI Elements, `Reasoning`).
- Detener congela lo dicho y lo conserva; reintentar es un turno nuevo.
- La cola sale en orden, tiene tope y nada se fusiona a escondidas.
- El final se sigue solo si ya estabas ahí; un botón devuelve al final.
- Se corrige la pregunta, no la respuesta.
- Imágenes y videos: lugar reservado para que nada salte, nada arranca solo, el video se baja por partes, y si no se puede ver siempre queda la descarga.

## Fuera de alcance
- La cola en Hermes Phone (usa el contrato de siempre).
- Crear videos (cuesta bastante más que una imagen; se decide aparte).
- Pintar con el mouse una zona exacta de la imagen (se puede señalar un punto, no recortar un área).
- Buscar dentro de la conversación y ramificarla.
