# Tareas

## Compartido
- [x] Mensajes, eventos, minutos citados y texto para copiar (`packages/shared/src/junta-chat.ts`)

## Agente
- [x] `LiveChat` con cola, solo lo nuevo por pregunta, detener y cierre (`meetings/live-chat.ts`)
- [x] `cancel(id)` y tiempo de espera propio en el motor rápido
- [x] Chat sobre el acta (`meetings/acta-chat.ts`) y guardado (`meetings/chat-store.ts`)
- [x] Rutas (`meetings/chat-routes.ts`) y `meetings.chat` en el catálogo y en el reparto del gasto

## Web
- [x] Chat reutilizable (`components/juntas/JuntaChat.tsx`)
- [x] Tres columnas o pestañas según el ancho, ⌘J, cita desde líneas y ayudas, minuto que salta a la línea
- [x] Copiar hasta ahora: todo, 5 o 15 minutos; también al procesar y si algo falla
- [x] Ventanita flotante y acta

## Verificado
- [x] Pruebas de contrato (`meetings/live-chat.test.ts`), tipos y suite completa
- [x] Ensayo con modelo real y transcripción de guion: en vivo, detener, tope, cierre, acta
- [x] Navegador: 1440, 1920 y 390 px, claro y oscuro, recarga a mitad de junta
- [x] Agente muerto a mitad de una respuesta: el acta recuperada trae su chat y se puede seguir preguntando (ensayo aislado, 29-dic-2026)

## Falta
- [ ] Una junta real con voz
- [ ] El chat en Hermes Phone
